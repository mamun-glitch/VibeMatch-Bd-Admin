import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
const app=initializeApp(firebaseConfig);
export const auth=getAuth(app);
const googleProvider=new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt:'select_account'});
export const signInAdminWithGoogle=()=>signInWithPopup(auth,googleProvider);
export const signOutAdmin=()=>signOut(auth);
