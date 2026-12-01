import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import { initializeFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

// Config configured from user provided snippet
const firebaseConfig = {
  apiKey: "AIzaSyAB39ckyMDGUypP0ErfMNWVRTYijTYisTs",
  authDomain: "gen-lang-client-0706051933.firebaseapp.com",
  projectId: "gen-lang-client-0706051933",
  storageBucket: "gen-lang-client-0706051933.firebasestorage.app",
  messagingSenderId: "578720793464",
  appId: "1:578720793464:web:40e1a889832d7dd29a7e8d",
  measurementId: "G-LSSYHE4HFJ"
};

// Helper to check if the user has updated the config
export const isFirebaseConfigured = firebaseConfig.apiKey !== "YOUR_API_KEY_HERE" && 
                                   !firebaseConfig.apiKey.includes("YOUR_API_KEY");

// Initialize Firebase (Compat)
export const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);

// Initialize Auth (Compat)
export const auth = app.auth();

// Initialize Firestore (Modular, passing compat app)
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true });

// Initialize Storage & Cloud Functions (Modular)
export const storage = getStorage(app);
export const functions = getFunctions(app);