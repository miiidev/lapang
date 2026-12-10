"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AuthSessionState,
  getAuthAdapter,
  migrateLocalDataToCloud,
} from "@/lib/auth";
import { CourseColorKey, extractCourseCode } from "@/lib/courseColors";
import { addDays, getNowTimeMY, getTodayMY, WeekdayIndex } from "@/lib/dates";
import { getFirebaseClient } from "@/lib/firebase/client";
import { reshuffleAllPlans } from "@/lib/schedule/multiPlan";
import {
  DEFAULT_TIMETABLE_DATA,
  PlanData,
  PlanRecord,
  TimetableData,
} from "@/lib/schedule/types";
import {
  getStorageRepo,
  loadSampleSemesterIntoRepo,
  StorageRepository,
  TimetableEnvelope,
} from "@/lib/storage";
import { FirebaseStorageRepository } from "@/lib/storage/firebaseRepo";

export type SyncStatus = "idle" | "syncing" | "offline" | "error";

interface LapangContextValue {
  repo: StorageRepository;
  session: AuthSessionState;
  syncStatus: SyncStatus;
  timetableEnv: TimetableEnvelope | null;
  plans: PlanRecord[];
  isReady: boolean;
  isSyncingAuth: boolean;
  refresh: () => Promise<void>;
  signInWithGoogle: () => Promise<{
    migratedPlans: number;
    migratedTimetable: boolean;
  }>;
  signOut: () => Promise<void>;
  saveTimetable: (
    data: TimetableData,
    opts?: { autoReshuffle?: boolean }
  ) => Promise<TimetableEnvelope>;
  createPlan: (input: { title: string; data: PlanData }) => Promise<PlanRecord>;
  updatePlan: (
    id: string,
    patch: { title?: string; data?: PlanData }
  ) => Promise<PlanRecord>;
  deletePlan: (id: string) => Promise<void>;
  saveAllPlans: (plans: PlanRecord[]) => Promise<PlanRecord[]>;
  reshufflePlans: () => Promise<{
    totalScheduledHours: number;
    totalUnscheduledHours: number;
  }>;
  toggleSessionDone: (
    planId: string,
    stepId: string,
    sessionId: string
  ) => Promise<void>;
  pushSessionByOneDay: (
    planId: string,
    stepId: string,
    sessionId: string
  ) => Promise<string | null>;
  moveStudySession: (
    planId: string,
    stepId: string,
    sessionId: string,
    next: { date: string; start: string; end: string }
  ) => Promise<void>;
  moveFixedClass: (
    classId: string,
    next: { day: WeekdayIndex; start: string; end: string }
  ) => Promise<void>;
  updateFixedClass: (
    classId: string,
    patch: {
      name?: string;
      venue?: string;
      day?: WeekdayIndex;
      start?: string;
      end?: string;
      color?: CourseColorKey;
    }
  ) => Promise<void>;
  deleteFixedClass: (classId: string) => Promise<void>;
  cancelClassForDate: (classId: string, date: string) => Promise<void>;
  restoreCancelledClassesForDate: (date: string) => Promise<void>;
  updateClassSubjectColor: (
    subjectName: string,
    color: CourseColorKey
  ) => Promise<void>;
  updatePlanColor: (planId: string, color: CourseColorKey) => Promise<void>;
  blockGapAsBusy: (
    date: string,
    start: string,
    end: string,
    note?: string
  ) => Promise<void>;
  loadSampleSemester: () => Promise<void>;
  clearAllData: () => Promise<void>;
}

const LapangContext = createContext<LapangContextValue | null>(null);

export function LapangProvider({ children }: { children: React.ReactNode }) {
  const localRepo = useMemo(() => getStorageRepo(), []);
  const auth = useMemo(() => getAuthAdapter(), []);

  const [session, setSession] = useState<AuthSessionState>({
    mode: "local",
    user: null,
    cloudSyncConfigured: false,
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [timetableEnv, setTimetableEnv] = useState<TimetableEnvelope | null>(
    null
  );
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isSyncingAuth, setIsSyncingAuth] = useState(false);

  const migratedUidsRef = useRef<Set<string>>(new Set());

  // Track browser online/offline state + auto-sync when returning to app foreground (laptop <-> phone)
  useEffect(() => {
    const syncOnline = () => {
      setSyncStatus((prev) =>
        navigator.onLine ? (prev === "offline" ? "idle" : prev) : "offline"
      );
    };
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  const activeRepo = useMemo<StorageRepository>(() => {
    if (session.mode === "firebase" && session.user) {
      const fb = getFirebaseClient();
      if (fb) {
        return new FirebaseStorageRepository({
          db: fb.db,
          uid: session.user.id,
        });
      }
    }
    return localRepo;
  }, [session.mode, session.user, localRepo]);

  const withSyncStatus = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSyncStatus("offline");
      } else if (activeRepo.mode === "firebase") {
        setSyncStatus("syncing");
      }
      try {
        const res = await fn();
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine
            ? "offline"
            : "idle"
        );
        return res;
      } catch (err) {
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine
            ? "offline"
            : "error"
        );
        throw err;
      }
    },
    [activeRepo.mode]
  );

  const refreshWithRepo = useCallback(async (targetRepo: StorageRepository) => {
    const [nextTimetable, nextPlans] = await Promise.all([
      targetRepo.getTimetable(),
      targetRepo.listPlans(),
    ]);
    setTimetableEnv(nextTimetable);
    setPlans(nextPlans);
    setIsReady(true);
  }, []);

  const refresh = useCallback(async () => {
    await withSyncStatus(() => refreshWithRepo(activeRepo));
  }, [activeRepo, refreshWithRepo, withSyncStatus]);

  useEffect(() => {
    const unsubscribe = auth.subscribe((nextSession) => {
      setSession(nextSession);
    });
    return () => unsubscribe();
  }, [auth]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      if (
        activeRepo.mode === "firebase" &&
        session.user &&
        !migratedUidsRef.current.has(session.user.id)
      ) {
        migratedUidsRef.current.add(session.user.id);
        try {
          await migrateLocalDataToCloud(localRepo, activeRepo);
        } catch {
          // Non-fatal
        }
      }
      if (!active) return;
      try {
        await refreshWithRepo(activeRepo);
      } catch {
        setSyncStatus("error");
        setIsReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [activeRepo, localRepo, refreshWithRepo, session.user]);

  // Gap #3: Auto-refresh from Cloud Firestore whenever PWA returns to foreground
  useEffect(() => {
    if (activeRepo.mode !== "firebase") return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void refreshWithRepo(activeRepo).catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [activeRepo, refreshWithRepo]);

  const signInWithGoogle = useCallback(async () => {
    setIsSyncingAuth(true);
    try {
      const user = await auth.signInWithGoogle();
      const fb = getFirebaseClient();
      let migrationResult = { migratedPlans: 0, migratedTimetable: false };
      if (fb) {
        const cloudRepo = new FirebaseStorageRepository({
          db: fb.db,
          uid: user.id,
        });
        migratedUidsRef.current.add(user.id);
        migrationResult = await migrateLocalDataToCloud(localRepo, cloudRepo);
        await refreshWithRepo(cloudRepo);
      }
      return migrationResult;
    } finally {
      setIsSyncingAuth(false);
    }
  }, [auth, localRepo, refreshWithRepo]);

  const signOut = useCallback(async () => {
    setIsSyncingAuth(true);
    try {
      await auth.signOut();
      await refreshWithRepo(localRepo);
    } finally {
      setIsSyncingAuth(false);
    }
  }, [auth, localRepo, refreshWithRepo]);

  const saveTimetable = useCallback(
    async (data: TimetableData, opts?: { autoReshuffle?: boolean }) =>
      withSyncStatus(async () => {
        const saved = await activeRepo.saveTimetable(data);
        if (opts?.autoReshuffle !== false) {
          const currentPlans = await activeRepo.listPlans();
          if (currentPlans.length > 0) {
            const reshuffled = reshuffleAllPlans({
              plans: currentPlans,
              timetable: saved.data,
              today: getTodayMY(),
              now: getNowTimeMY(),
            });
            await activeRepo.saveAllPlans(reshuffled.plans);
          }
        }
        await refreshWithRepo(activeRepo);
        return saved;
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const createPlan = useCallback(
    async (input: { title: string; data: PlanData }) =>
      withSyncStatus(async () => {
        const created = await activeRepo.createPlan(input);
        await refreshWithRepo(activeRepo);
        return created;
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const updatePlan = useCallback(
    async (id: string, patch: { title?: string; data?: PlanData }) =>
      withSyncStatus(async () => {
        const updated = await activeRepo.updatePlan(id, patch);
        await refreshWithRepo(activeRepo);
        return updated;
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const deletePlan = useCallback(
    async (id: string) =>
      withSyncStatus(async () => {
        await activeRepo.deletePlan(id);
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const saveAllPlans = useCallback(
    async (nextPlans: PlanRecord[]) =>
      withSyncStatus(async () => {
        const saved = await activeRepo.saveAllPlans(nextPlans);
        await refreshWithRepo(activeRepo);
        return saved;
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const reshufflePlans = useCallback(
    async () =>
      withSyncStatus(async () => {
        const [ttEnv, currentPlans] = await Promise.all([
          activeRepo.getTimetable(),
          activeRepo.listPlans(),
        ]);
        const tt = ttEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const res = reshuffleAllPlans({
          plans: currentPlans,
          timetable: tt,
          today: getTodayMY(),
          now: getNowTimeMY(),
        });
        if (currentPlans.length > 0) {
          await activeRepo.saveAllPlans(res.plans);
        }
        await refreshWithRepo(activeRepo);
        return {
          totalScheduledHours: res.totalScheduledHours,
          totalUnscheduledHours: res.totalUnscheduledHours,
        };
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  // Optimistic 0ms UI update on session tick!
  const toggleSessionDone = useCallback(
    async (planId: string, stepId: string, sessionId: string) => {
      setPlans((prev) =>
        prev.map((p) => {
          if (p.id !== planId) return p;
          return {
            ...p,
            data: {
              ...p.data,
              steps: p.data.steps.map((step) => {
                if (step.id !== stepId) return step;
                const nextSessions = step.sessions.map((s) =>
                  s.id === sessionId ? { ...s, done: !s.done } : s
                );
                const allDone =
                  nextSessions.length > 0 && nextSessions.every((s) => s.done);
                return { ...step, sessions: nextSessions, done: allDone };
              }),
            },
          };
        })
      );

      await withSyncStatus(async () => {
        const existing = await activeRepo.getPlan(planId);
        if (!existing) return;

        const updatedSteps = existing.data.steps.map((step) => {
          if (step.id !== stepId) return step;
          const nextSessions = step.sessions.map((s) =>
            s.id === sessionId ? { ...s, done: !s.done } : s
          );
          const allDone =
            nextSessions.length > 0 && nextSessions.every((s) => s.done);
          return { ...step, sessions: nextSessions, done: allDone };
        });

        await activeRepo.updatePlan(planId, {
          data: { ...existing.data, steps: updatedSteps },
        });
        await refreshWithRepo(activeRepo);
      });
    },
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const pushSessionByOneDay = useCallback(
    async (planId: string, stepId: string, sessionId: string) =>
      withSyncStatus(async () => {
        const existing = await activeRepo.getPlan(planId);
        if (!existing) return null;
        let nextDateOut: string | null = null;

        const updatedSteps = existing.data.steps.map((step) => {
          if (step.id !== stepId) return step;
          const nextSessions = step.sessions
            .map((s) => {
              if (s.id !== sessionId) return s;
              const movedDate = addDays(s.date, 1);
              nextDateOut = movedDate;
              return { ...s, date: movedDate };
            })
            .sort((a, b) =>
              a.date === b.date
                ? a.start.localeCompare(b.start)
                : a.date.localeCompare(b.date)
            );
          return { ...step, sessions: nextSessions };
        });

        if (!nextDateOut) return null;
        await activeRepo.updatePlan(planId, {
          data: { ...existing.data, steps: updatedSteps },
        });
        await refreshWithRepo(activeRepo);
        return nextDateOut;
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const moveStudySession = useCallback(
    async (
      planId: string,
      stepId: string,
      sessionId: string,
      next: { date: string; start: string; end: string }
    ) => {
      // Optimistic 0ms update so drag release never flickers back
      setPlans((prev) =>
        prev.map((p) => {
          if (p.id !== planId) return p;
          return {
            ...p,
            data: {
              ...p.data,
              steps: p.data.steps.map((st) => {
                if (st.id !== stepId) return st;
                return {
                  ...st,
                  sessions: st.sessions
                    .map((s) =>
                      s.id === sessionId
                        ? {
                            ...s,
                            date: next.date,
                            start: next.start,
                            end: next.end,
                          }
                        : s
                    )
                    .sort((a, b) =>
                      a.date === b.date
                        ? a.start.localeCompare(b.start)
                        : a.date.localeCompare(b.date)
                    ),
                };
              }),
            },
          };
        })
      );

      await withSyncStatus(async () => {
        const existing = await activeRepo.getPlan(planId);
        if (!existing) return;
        const updatedSteps = existing.data.steps.map((st) => {
          if (st.id !== stepId) return st;
          return {
            ...st,
            sessions: st.sessions
              .map((s) =>
                s.id === sessionId
                  ? { ...s, date: next.date, start: next.start, end: next.end }
                  : s
              )
              .sort((a, b) =>
                a.date === b.date
                  ? a.start.localeCompare(b.start)
                  : a.date.localeCompare(b.date)
              ),
          };
        });
        await activeRepo.updatePlan(planId, {
          data: { ...existing.data, steps: updatedSteps },
        });
        await refreshWithRepo(activeRepo);
      });
    },
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const moveFixedClass = useCallback(
    async (
      classId: string,
      next: { day: WeekdayIndex; start: string; end: string }
    ) => {
      // Optimistic 0ms update so drag release lands immediately
      setTimetableEnv((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          data: {
            ...prev.data,
            classes: prev.data.classes.map((c) =>
              c.id === classId
                ? { ...c, day: next.day, start: next.start, end: next.end }
                : c
            ),
          },
        };
      });

      await withSyncStatus(async () => {
        const currentEnv = await activeRepo.getTimetable();
        const tt = currentEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const nextClasses = tt.classes.map((c) =>
          c.id === classId
            ? { ...c, day: next.day, start: next.start, end: next.end }
            : c
        );
        await activeRepo.saveTimetable({ ...tt, classes: nextClasses });
        await refreshWithRepo(activeRepo);
      });
    },
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const updateFixedClass = useCallback(
    async (
      classId: string,
      patch: {
        name?: string;
        venue?: string;
        day?: WeekdayIndex;
        start?: string;
        end?: string;
        color?: CourseColorKey;
      }
    ) =>
      withSyncStatus(async () => {
        const currentEnv = await activeRepo.getTimetable();
        const tt = currentEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const nextClasses = tt.classes.map((c) => {
          if (c.id !== classId) return c;
          return {
            ...c,
            name: patch.name !== undefined ? patch.name.trim() || c.name : c.name,
            venue:
              patch.venue !== undefined
                ? patch.venue.trim() || undefined
                : c.venue,
            day: patch.day !== undefined ? patch.day : c.day,
            start: patch.start !== undefined ? patch.start : c.start,
            end: patch.end !== undefined ? patch.end : c.end,
            color: patch.color !== undefined ? patch.color : c.color,
          };
        });
        await activeRepo.saveTimetable({ ...tt, classes: nextClasses });
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const deleteFixedClass = useCallback(
    async (classId: string) =>
      withSyncStatus(async () => {
        const currentEnv = await activeRepo.getTimetable();
        const tt = currentEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const nextClasses = tt.classes.filter((c) => c.id !== classId);
        await activeRepo.saveTimetable({ ...tt, classes: nextClasses });
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const cancelClassForDate = useCallback(
    async (classId: string, date: string) =>
      withSyncStatus(async () => {
        const currentEnv = await activeRepo.getTimetable();
        const tt = currentEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const already = (tt.cancelledClasses ?? []).some(
          (c) => c.date === date && c.classId === classId
        );
        if (already) return;
        const nextTt: TimetableData = {
          ...tt,
          cancelledClasses: [...(tt.cancelledClasses ?? []), { date, classId }],
        };
        await activeRepo.saveTimetable(nextTt);
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const restoreCancelledClassesForDate = useCallback(
    async (date: string) =>
      withSyncStatus(async () => {
        const currentEnv = await activeRepo.getTimetable();
        const tt = currentEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const nextCancelled = (tt.cancelledClasses ?? []).filter(
          (c) => c.date !== date
        );
        await activeRepo.saveTimetable({
          ...tt,
          cancelledClasses: nextCancelled,
        });
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const updateClassSubjectColor = useCallback(
    async (subjectName: string, color: CourseColorKey) =>
      withSyncStatus(async () => {
        const targetCode = extractCourseCode(subjectName);
        const currentEnv = await activeRepo.getTimetable();
        const tt = currentEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const nextClasses = tt.classes.map((cls) =>
          extractCourseCode(cls.name) === targetCode ? { ...cls, color } : cls
        );
        await activeRepo.saveTimetable({ ...tt, classes: nextClasses });
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const updatePlanColor = useCallback(
    async (planId: string, color: CourseColorKey) =>
      withSyncStatus(async () => {
        const existing = await activeRepo.getPlan(planId);
        if (!existing) return;
        await activeRepo.updatePlan(planId, {
          data: { ...existing.data, color },
        });
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const blockGapAsBusy = useCallback(
    async (date: string, start: string, end: string, note: string = "Rest / Busy") =>
      withSyncStatus(async () => {
        const currentEnv = await activeRepo.getTimetable();
        const tt = currentEnv?.data ?? DEFAULT_TIMETABLE_DATA;
        const nextTt: TimetableData = {
          ...tt,
          busy: [
            ...tt.busy,
            {
              id: `busy_${Date.now().toString(36)}`,
              date,
              start,
              end,
              note,
            },
          ],
        };
        await activeRepo.saveTimetable(nextTt);
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const loadSampleSemester = useCallback(
    async () =>
      withSyncStatus(async () => {
        await loadSampleSemesterIntoRepo(activeRepo, getTodayMY());
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const clearAllData = useCallback(
    async () =>
      withSyncStatus(async () => {
        await activeRepo.clearAll();
        await refreshWithRepo(activeRepo);
      }),
    [activeRepo, refreshWithRepo, withSyncStatus]
  );

  const value = useMemo<LapangContextValue>(
    () => ({
      repo: activeRepo,
      session,
      syncStatus,
      timetableEnv,
      plans,
      isReady,
      isSyncingAuth,
      refresh,
      signInWithGoogle,
      signOut,
      saveTimetable,
      createPlan,
      updatePlan,
      deletePlan,
      saveAllPlans,
      reshufflePlans,
      toggleSessionDone,
      pushSessionByOneDay,
      moveStudySession,
      moveFixedClass,
      updateFixedClass,
      deleteFixedClass,
      cancelClassForDate,
      restoreCancelledClassesForDate,
      updateClassSubjectColor,
      updatePlanColor,
      blockGapAsBusy,
      loadSampleSemester,
      clearAllData,
    }),
    [
      activeRepo,
      session,
      syncStatus,
      timetableEnv,
      plans,
      isReady,
      isSyncingAuth,
      refresh,
      signInWithGoogle,
      signOut,
      saveTimetable,
      createPlan,
      updatePlan,
      deletePlan,
      saveAllPlans,
      reshufflePlans,
      toggleSessionDone,
      pushSessionByOneDay,
      moveStudySession,
      moveFixedClass,
      updateFixedClass,
      deleteFixedClass,
      cancelClassForDate,
      restoreCancelledClassesForDate,
      updateClassSubjectColor,
      updatePlanColor,
      blockGapAsBusy,
      loadSampleSemester,
      clearAllData,
    ]
  );

  return (
    <LapangContext.Provider value={value}>{children}</LapangContext.Provider>
  );
}

export function useLapang(): LapangContextValue {
  const ctx = useContext(LapangContext);
  if (!ctx) {
    throw new Error("useLapang must be used inside <LapangProvider>");
  }
  return ctx;
}
