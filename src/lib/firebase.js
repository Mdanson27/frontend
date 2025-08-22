// src/lib/firebase.js
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const {
  VITE_FB_API_KEY,
  VITE_FB_AUTH_DOMAIN,
  VITE_FB_PROJECT_ID,
  VITE_FB_APP_ID,
  VITE_FB_STORAGE_BUCKET,
  VITE_FB_MEASUREMENT_ID, // optional
} = import.meta.env;

const firebaseConfig = {
  apiKey: VITE_FB_API_KEY,
  authDomain: VITE_FB_AUTH_DOMAIN,
  projectId: VITE_FB_PROJECT_ID,
  // use explicit env if provided, otherwise derive from project id
  storageBucket:
    VITE_FB_STORAGE_BUCKET || `${VITE_FB_PROJECT_ID}.firebasestorage.app`,
  appId: VITE_FB_APP_ID,
  ...(VITE_FB_MEASUREMENT_ID
    ? { measurementId: VITE_FB_MEASUREMENT_ID }
    : {}),
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export default app;
