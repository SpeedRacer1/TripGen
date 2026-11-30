import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  updateDoc,
  query,
  orderBy,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { SavedTrip, Journal, JournalEntry, UserSettings } from '../types';

export interface LoadedUserData {
  savedTrips: SavedTrip[];
  journals: Journal[];
  settings: UserSettings;
}

/**
 * Ensure the user profile document exists in Firestore.
 */
export async function ensureUserProfile(uid: string, email: string | null): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    await setDoc(userRef, {
      email,
      createdAt: Date.now(),
      settings: { defaultPreferences: '' },
      migratedToSubcollections: true,
    });
  }
}

/**
 * One-time, idempotent migration from legacy arrays on `users/{uid}`
 * into scalable subcollections (`trips`, `journals`, `journals/{id}/entries`).
 */
async function migrateLegacyArraysIfNeeded(
  uid: string,
  userData: Record<string, unknown>
): Promise<void> {
  if (userData.migratedToSubcollections) return;

  const legacyTrips = Array.isArray(userData.savedTrips)
    ? (userData.savedTrips as SavedTrip[])
    : [];
  const legacyJournals = Array.isArray(userData.journals)
    ? (userData.journals as Journal[])
    : [];

  if (legacyTrips.length > 0 || legacyJournals.length > 0) {
    const batch = writeBatch(db);

    for (const trip of legacyTrips) {
      if (!trip?.id) continue;
      batch.set(doc(db, 'users', uid, 'trips', trip.id), trip, { merge: true });
    }

    for (const journal of legacyJournals) {
      if (!journal?.id) continue;
      const { entries = [], ...journalMeta } = journal;
      batch.set(doc(db, 'users', uid, 'journals', journal.id), journalMeta, { merge: true });

      for (const entry of entries) {
        if (!entry?.id) continue;
        batch.set(
          doc(db, 'users', uid, 'journals', journal.id, 'entries', entry.id),
          entry,
          { merge: true }
        );
      }
    }

    batch.set(doc(db, 'users', uid), { migratedToSubcollections: true }, { merge: true });
    await batch.commit();
  } else {
    await setDoc(doc(db, 'users', uid), { migratedToSubcollections: true }, { merge: true });
  }
}

/**
 * Load user settings, trips subcollection, and journals + entries subcollections.
 */
export async function loadUserVoyageData(uid: string): Promise<LoadedUserData> {
  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);

  let settings: UserSettings = { defaultPreferences: '' };
  if (userSnap.exists()) {
    const data = userSnap.data();
    if (data.settings) {
      settings = data.settings as UserSettings;
    }
    await migrateLegacyArraysIfNeeded(uid, data);
  }

  const [tripsSnap, journalsSnap] = await Promise.all([
    getDocs(query(collection(db, 'users', uid, 'trips'), orderBy('timestamp', 'desc'))),
    getDocs(query(collection(db, 'users', uid, 'journals'), orderBy('createdAt', 'desc'))),
  ]);

  const savedTrips: SavedTrip[] = tripsSnap.docs.map((d) => d.data() as SavedTrip);

  const journals: Journal[] = await Promise.all(
    journalsSnap.docs.map(async (jDoc) => {
      const jMeta = jDoc.data() as Omit<Journal, 'entries'>;
      const entriesSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'journals', jDoc.id, 'entries'),
          orderBy('timestamp', 'desc')
        )
      );
      const entries: JournalEntry[] = entriesSnap.docs.map((e) => e.data() as JournalEntry);
      return {
        ...jMeta,
        id: jMeta.id || jDoc.id,
        entries,
      };
    })
  );

  return { savedTrips, journals, settings };
}

function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export async function saveUserTrip(uid: string, trip: SavedTrip): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'trips', trip.id), stripUndefined(trip));
}

export async function deleteUserTrip(uid: string, tripId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'trips', tripId));
}

export async function createUserJournal(uid: string, journal: Journal): Promise<void> {
  const { entries: _entries, ...meta } = journal;
  await setDoc(doc(db, 'users', uid, 'journals', journal.id), stripUndefined(meta));
}

export async function addUserJournalEntry(
  uid: string,
  journalId: string,
  entry: JournalEntry
): Promise<void> {
  await setDoc(
    doc(db, 'users', uid, 'journals', journalId, 'entries', entry.id),
    stripUndefined(entry)
  );
}

export async function deleteUserJournal(uid: string, journalId: string): Promise<void> {
  const entriesRef = collection(db, 'users', uid, 'journals', journalId, 'entries');
  const entriesSnap = await getDocs(entriesRef);
  const batch = writeBatch(db);
  entriesSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'users', uid, 'journals', journalId));
  await batch.commit();
}

export async function saveUserSettings(uid: string, settings: UserSettings): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { settings: stripUndefined(settings) });
}
