import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from "firebase/auth";
import { getFirebaseClient, isFirebaseConfigured } from "@/lib/firebase/client";
import { StorageRepository } from "@/lib/storage/types";

export interface AuthUser {
  id: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
}

export interface AuthSessionState {
  mode: "local" | "firebase";
  user: AuthUser | null;
  cloudSyncConfigured: boolean;
}

export interface AuthAdapter {
  getSession(): Promise<AuthSessionState>;
  subscribe(listener: (state: AuthSessionState) => void): () => void;
  signInWithGoogle(): Promise<AuthUser>;
  signOut(): Promise<void>;
}

function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    id: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    isAnonymous: user.isAnonymous,
  };
}

/**
 * Hybrid AuthAdapter:
 * - Works 100% locally with zero login wall when signed out or before Firebase env vars are set.
 * - Activates Google Sign-In + Firestore cloud sync automatically once NEXT_PUBLIC_FIREBASE_* are configured.
 */
export class FirebaseAuthAdapter implements AuthAdapter {
  async getSession(): Promise<AuthSessionState> {
    const configured = isFirebaseConfigured();
    const client = getFirebaseClient();
    if (!configured || !client) {
      return {
        mode: "local",
        user: null,
        cloudSyncConfigured: configured,
      };
    }

    const user = mapFirebaseUser(client.auth.currentUser);
    return {
      mode: user ? "firebase" : "local",
      user,
      cloudSyncConfigured: true,
    };
  }

  subscribe(listener: (state: AuthSessionState) => void): () => void {
    const configured = isFirebaseConfigured();
    const client = getFirebaseClient();
    if (!configured || !client) {
      listener({
        mode: "local",
        user: null,
        cloudSyncConfigured: configured,
      });
      return () => {};
    }

    return onAuthStateChanged(client.auth, (fbUser) => {
      const user = mapFirebaseUser(fbUser);
      listener({
        mode: user ? "firebase" : "local",
        user,
        cloudSyncConfigured: true,
      });
    });
  }

  async signInWithGoogle(): Promise<AuthUser> {
    const client = getFirebaseClient();
    if (!client) {
      throw new Error(
        "Firebase is not configured yet. Add NEXT_PUBLIC_FIREBASE_* keys to .env.local and restart."
      );
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const cred = await signInWithPopup(client.auth, provider);
    const mapped = mapFirebaseUser(cred.user);
    if (!mapped) {
      throw new Error("Google sign-in returned no user.");
    }
    return mapped;
  }

  async signOut(): Promise<void> {
    const client = getFirebaseClient();
    if (!client) return;
    await firebaseSignOut(client.auth);
  }
}

let authSingleton: AuthAdapter | null = null;

export function getAuthAdapter(): AuthAdapter {
  if (!authSingleton) {
    authSingleton = new FirebaseAuthAdapter();
  }
  return authSingleton;
}

/**
 * Migrates local timetable & plans into a cloud StorageRepository on first sign-in
 * without overwriting existing cloud data (idempotent).
 */
export async function migrateLocalDataToCloud(
  localRepo: StorageRepository,
  cloudRepo: StorageRepository
): Promise<{ migratedPlans: number; migratedTimetable: boolean }> {
  const [localTimetable, localPlans, cloudTimetable, cloudPlans] =
    await Promise.all([
      localRepo.getTimetable(),
      localRepo.listPlans(),
      cloudRepo.getTimetable(),
      cloudRepo.listPlans(),
    ]);

  let migratedTimetable = false;
  if (localTimetable && !cloudTimetable) {
    await cloudRepo.saveTimetable(localTimetable.data);
    migratedTimetable = true;
  }

  const existingIds = new Set(cloudPlans.map((p) => p.id));
  let migratedPlans = 0;
  for (const plan of localPlans) {
    if (!existingIds.has(plan.id)) {
      await cloudRepo.createPlan({
        id: plan.id,
        title: plan.title,
        data: plan.data,
      });
      migratedPlans++;
    }
  }

  return { migratedPlans, migratedTimetable };
}
