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
import { getNowTimeMY, getTodayMY } from "@/lib/dates";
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

interface LapangContextValue {
  repo: StorageRepository;
  session: AuthSessionState;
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
  const [timetableEnv, setTimetableEnv] = useState<TimetableEnvelope | null>(
    null
  );
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isSyncingAuth, setIsSyncingAuth] = useState(false);

  const migratedUidsRef = useRef<Set<string>>(new Set());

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
    await refreshWithRepo(activeRepo);
  }, [activeRepo, refreshWithRepo]);

  // Subscribe to Firebase Auth state changes (falls back immediately to local-first when unconfigured/signed out)
  useEffect(() => {
    const unsubscribe = auth.subscribe((nextSession) => {
      setSession(nextSession);
    });
    return () => unsubscribe();
  }, [auth]);

  // Reload timetable & plans whenever activeRepo changes (e.g. local <-> Firebase user)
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
          // Non-fatal: continue loading cloud data
        }
      }
      if (!active) return;
      await refreshWithRepo(activeRepo);
    });
    return () => {
      active = false;
    };
  }, [activeRepo, localRepo, refreshWithRepo, session.user]);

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
    async (data: TimetableData, opts?: { autoReshuffle?: boolean }) => {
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
    },
    [activeRepo, refreshWithRepo]
  );

  const createPlan = useCallback(
    async (input: { title: string; data: PlanData }) => {
      const created = await activeRepo.createPlan(input);
      await refreshWithRepo(activeRepo);
      return created;
    },
    [activeRepo, refreshWithRepo]
  );

  const updatePlan = useCallback(
    async (id: string, patch: { title?: string; data?: PlanData }) => {
      const updated = await activeRepo.updatePlan(id, patch);
      await refreshWithRepo(activeRepo);
      return updated;
    },
    [activeRepo, refreshWithRepo]
  );

  const deletePlan = useCallback(
    async (id: string) => {
      await activeRepo.deletePlan(id);
      await refreshWithRepo(activeRepo);
    },
    [activeRepo, refreshWithRepo]
  );

  const saveAllPlans = useCallback(
    async (nextPlans: PlanRecord[]) => {
      const saved = await activeRepo.saveAllPlans(nextPlans);
      await refreshWithRepo(activeRepo);
      return saved;
    },
    [activeRepo, refreshWithRepo]
  );

  const reshufflePlans = useCallback(async () => {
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
  }, [activeRepo, refreshWithRepo]);

  const toggleSessionDone = useCallback(
    async (planId: string, stepId: string, sessionId: string) => {
      const existing = await activeRepo.getPlan(planId);
      if (!existing) return;

      const updatedSteps = existing.data.steps.map((step) => {
        if (step.id !== stepId) return step;
        const nextSessions = step.sessions.map((s) =>
          s.id === sessionId ? { ...s, done: !s.done } : s
        );
        const allDone =
          nextSessions.length > 0 && nextSessions.every((s) => s.done);
        return {
          ...step,
          sessions: nextSessions,
          done: allDone,
        };
      });

      await activeRepo.updatePlan(planId, {
        data: {
          ...existing.data,
          steps: updatedSteps,
        },
      });
      await refreshWithRepo(activeRepo);
    },
    [activeRepo, refreshWithRepo]
  );

  const loadSampleSemester = useCallback(async () => {
    await loadSampleSemesterIntoRepo(activeRepo, getTodayMY());
    await refreshWithRepo(activeRepo);
  }, [activeRepo, refreshWithRepo]);

  const clearAllData = useCallback(async () => {
    await activeRepo.clearAll();
    await refreshWithRepo(activeRepo);
  }, [activeRepo, refreshWithRepo]);

  const value = useMemo<LapangContextValue>(
    () => ({
      repo: activeRepo,
      session,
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
      loadSampleSemester,
      clearAllData,
    }),
    [
      activeRepo,
      session,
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
