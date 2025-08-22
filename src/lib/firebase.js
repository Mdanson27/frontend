// src/lib/firebase.js
import { initializeApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
// (Optional) import { getAnalytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyCyCGq10iXZBLAEkHamnpQbZtYrnYIB_IQ",
  authDomain: "zimba-rent.firebaseapp.com",
  projectId: "zimba-rent",
  storageBucket: "zimba-rent.firebasestorage.app",
  messagingSenderId: "908195009377",
  appId: "1:908195009377:web:a8be766e56926211f1ab20",
  measurementId: "G-SH3H199HZN",
};

// Guard against double init during Vite HMR
if (!getApps().length) {
  initializeApp(firebaseConfig);
  // analytics is optional; comment it out if you don't need it yet:
  // if (typeof window !== "undefined") getAnalytics();
}

export const auth = getAuth();
