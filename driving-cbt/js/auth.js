import { auth } from "./firebase.js";
import { saveProfile, isAdmin } from "./data.js";
import { loginMessage, signupMessage, lockedMessage, deviceBlockedMessage } from "./auth-messages.js";
import { latestTestMail, testBox } from "./test-mail.js";
import { loginLock, countWrongPassword, clearLoginLock, passwordChangedSince, emailCode, WRONG_PASSWORD } from "./limits.js";
import { deviceBlock, countDeviceFail, forgetDeviceFails } from "./device-guard.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword, 
    onAuthStateChanged, 
    signOut, 
    sendEmailVerification, 
    updateProfile 
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

// The Firebase connection lives in firebase.js (shared with the services, account
// and admin pages).

// After logging in, go back to the page that sent the person here (?next=...).
// Only plain page names on this site are accepted, never another website.
function nextPage() {
    const n = new URLSearchParams(location.search).get("next") || "";
    return /^[a-z-]+\.html(#[a-z0-9-]*)?$/.test(n) ? n : null;
}

// This browser's own storage, for the device guard (null when the browser refuses it).
const deviceStore = (() => { try { return window.localStorage; } catch { return null; } })();

document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements for Auth
    const loginScreen = document.getElementById('login-screen');
    const signupScreen = document.getElementById('signup-screen');
    const landingScreen = document.getElementById('landing-screen');
    
    const loginForm = document.getElementById('login-form');
    const signupForm = document.getElementById('signup-form');
    
    const goToSignup = document.getElementById('go-to-signup');
    const goToLogin = document.getElementById('go-to-login');
    
    const loginError = document.getElementById('login-error');
    const signupError = document.getElementById('signup-error');
    
    const userGreeting = document.getElementById('user-greeting');
    const logoutBtn = document.getElementById('logout-btn');

    const resendRow = document.getElementById('resend-row');
    const resendLink = document.getElementById('resend-verification');

    // Signup and "resend verification" both sign in temporarily. While that is
    // happening the auth-state listener must not sign the user out from under
    // them, or the verification email never gets sent.
    let authFlowInProgress = false;

    // Utility to switch screens safely
    function switchAuthScreen(from, to) {
        if(from) from.classList.remove('active');
        if(to) to.classList.add('active');
    }

    // A message stays until the next try clears it. On a slow connection the answer can
    // take many seconds, and a message that faded away read as "nothing happened".
    function showError(element, message, isSuccess = false) {
        if(element) {
            element.textContent = message;
            element.classList.remove('hidden');
            if (isSuccess) {
                element.style.color = '#059669';
                element.style.backgroundColor = 'rgba(16, 185, 129, 0.1)';
            } else {
                element.style.color = '';
                element.style.backgroundColor = '';
            }
        }
    }
    function clearMessage(element) {
        if(element) {
            element.textContent = '';
            element.classList.add('hidden');
        }
    }

    // Toggle between Login and Signup
    if(goToSignup) {
        goToSignup.addEventListener('click', (e) => {
            e.preventDefault();
            switchAuthScreen(loginScreen, signupScreen);
        });
    }

    if(goToLogin) {
        goToLogin.addEventListener('click', (e) => {
            e.preventDefault();
            switchAuthScreen(signupScreen, loginScreen);
        });
    }

    // Password visibility toggle
    document.querySelectorAll('.toggle-password').forEach(button => {
        button.addEventListener('click', function() {
            const targetId = this.getAttribute('data-target');
            const input = document.getElementById(targetId);
            
            if (input.type === 'password') {
                input.type = 'text';
                this.textContent = '🙈';
            } else {
                input.type = 'password';
                this.textContent = '👁️';
            }
        });
    });

    function showResendRow() {
        if(resendRow) resendRow.classList.remove('hidden');
    }

    // Test mode on this computer only (?emulator=1 on localhost): the local login
    // system never sends email, so put the verification link on the page instead.
    // On the live site this does nothing.
    async function showTestVerifyLink(email) {
        const mail = await latestTestMail(email, 'VERIFY_EMAIL');
        const box = mail && testBox(loginError);
        if (!box) return;
        box.textContent = 'Test mode: no email is sent on this computer. ';
        const link = document.createElement('a');
        link.href = '#';
        link.textContent = `Verify ${email} now`;
        link.addEventListener('click', async (e) => {
            e.preventDefault();
            const done = await fetch(mail.oobLink).then((r) => r.ok, () => false);
            box.textContent = done ? 'Email verified. You can log in now.' : 'That link no longer works. Click "Resend it" for a new one.';
        });
        box.append(link);
    }

    // "Forgot password?" takes the email already typed to the reset page.
    const forgotLink = document.getElementById('forgot-link');
    if (forgotLink) {
        forgotLink.addEventListener('click', () => {
            const email = document.getElementById('login-email').value.trim();
            forgotLink.href = 'reset-password.html' + (email ? `?email=${encodeURIComponent(email)}` : '');
        });
    }
    // Coming back from the reset page: fill in the email.
    const emailFromLink = new URLSearchParams(location.search).get('email');
    if (emailFromLink && document.getElementById('login-email')) document.getElementById('login-email').value = emailFromLink;

    // Handle Firebase Auth State Changes
    function renderAuthState(user) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));

        if (user) {
            if (!user.emailVerified) {
                // User exists but hasn't verified email
                showError(loginError, 'Please verify your email address to log in. Check your inbox!');
                showResendRow();
                showTestVerifyLink(user.email);
                signOut(auth);
                if(loginScreen) loginScreen.classList.add('active');
            } else {
                // Fully verified and logged in
                if(resendRow) resendRow.classList.add('hidden');
                document.getElementById('test-mail')?.remove();
                // Keep a profile so the admin page can count users and see who asked for what.
                const saved = saveProfile(user).catch((e) => console.warn("profile not saved", e.code ?? e.message));
                isAdmin(user.uid).then((admin) => document.querySelectorAll('[data-admin-link]').forEach((a) => a.classList.toggle('hidden', !admin)));
                const next = nextPage();
                // Leaving the page would cut the profile save short, so wait for it (at most 4 s).
                if (next) { Promise.race([saved, new Promise((r) => setTimeout(r, 4000))]).finally(() => { location.href = next; }); return; }
                if(userGreeting) {
                    const firstName = user.displayName ? user.displayName.split(' ')[0] : 'User';
                    userGreeting.textContent = `Welcome back, ${firstName}!`;
                }
                if(landingScreen) landingScreen.classList.add('active');
            }
        } else {
            // Not logged in
            if(loginScreen) loginScreen.classList.add('active');
        }
    }

    onAuthStateChanged(auth, (user) => {
        // Signup / login / resend drive their own UI and clean up after themselves.
        if (authFlowInProgress) return;
        renderAuthState(user);
    });

    // Every password typed on this page goes through two guards.
    //  - The lock on the email (in the database). While the email is locked every answer
    //    reads the same and nothing is counted: only a password set after the lock began
    //    (through "Forgot password?") gets in. Otherwise a wrong one is counted, and a
    //    right one clears the count (while still signed in, which the database requires).
    //  - The block on this device (device-guard.js): while blocked nothing is tried.
    const refusal = (code, until) => Object.assign(new Error(code), { code, until });
    async function signInChecked(email, password) {
        const blocked = deviceBlock(deviceStore);
        if (blocked) throw refusal('app/device-blocked', blocked);
        const lock = await loginLock(email);
        let userCredential;
        try {
            userCredential = await signInWithEmailAndPassword(auth, email, password);
        } catch (error) {
            if (!WRONG_PASSWORD.has(error.code)) throw lock.until ? refusal('app/locked', lock.until) : error;
            const until = lock.until || await countWrongPassword(email);
            const deviceUntil = countDeviceFail(deviceStore, await emailCode(email));
            if (deviceUntil) throw refusal('app/device-blocked', deviceUntil);
            if (until) throw refusal('app/locked', until);
            throw error;
        }
        if (lock.until && !(await passwordChangedSince(userCredential.user, lock.since))) {
            await signOut(auth);
            throw refusal('app/locked', lock.until);
        }
        forgetDeviceFails(deviceStore, await emailCode(email));
        if (lock.known) await clearLoginLock(email);
        return userCredential;
    }
    const signInProblem = (error) =>
        error.code === 'app/locked' ? lockedMessage(error.until)
        : error.code === 'app/device-blocked' ? deviceBlockedMessage(error.until)
        : loginMessage(error.code);

    // Handle Signup
    if(signupForm) {
        signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const name = document.getElementById('signup-name').value.trim();
            const email = document.getElementById('signup-email').value.trim();
            const password = document.getElementById('signup-password').value;
            const confirmPassword = document.getElementById('signup-confirm-password').value;

            if (!name || !email || !password || !confirmPassword) {
                showError(signupError, 'All fields are required.');
                return;
            }

            if (password !== confirmPassword) {
                showError(signupError, 'Passwords differ! Please correct the password.');
                return;
            }

            const btn = signupForm.querySelector('button[type=submit]');
            btn.disabled = true;
            btn.textContent = 'Creating account...';
            clearMessage(signupError);
            authFlowInProgress = true;

            try {
                // Create user in Firebase
                const userCredential = await createUserWithEmailAndPassword(auth, email, password);

                // Update their profile with their name. Not worth failing signup over.
                try {
                    await updateProfile(userCredential.user, { displayName: name });
                } catch (profileError) {
                    console.error("Profile update error:", profileError);
                }

                // Send verification email
                let emailSent = true;
                try {
                    await sendEmailVerification(userCredential.user);
                } catch (mailError) {
                    emailSent = false;
                    console.error("Verification email error:", mailError);
                }

                // Sign them out immediately so they are forced to verify
                await signOut(auth);

                switchAuthScreen(signupScreen, loginScreen);
                signupForm.reset();

                if (emailSent) {
                    showError(loginError, 'Account created! Please check your email to verify your account before logging in.', true);
                    showTestVerifyLink(email);
                } else {
                    showError(loginError, 'Account created, but we could not send the verification email. Enter your details below and use "Resend it".');
                }
                showResendRow();

            } catch (error) {
                console.error("Signup error:", error);
                showError(signupError, signupMessage(error.code));
            } finally {
                authFlowInProgress = false;
                btn.disabled = false;
                btn.textContent = 'Sign Up';
            }
        });
    }

    // Handle Login
    if(loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const email = document.getElementById('login-email').value.trim();
            const password = document.getElementById('login-password').value;

            if (!email || !password) {
                showError(loginError, 'Please enter email and password.');
                return;
            }

            const btn = loginForm.querySelector('button[type=submit]');
            btn.disabled = true;
            btn.textContent = 'Logging in...';
            clearMessage(loginError);
            authFlowInProgress = true;

            try {
                const userCredential = await signInChecked(email, password);
                authFlowInProgress = false;
                renderAuthState(userCredential.user);
            } catch (error) {
                console.error("Login error:", error);
                // A wrong email, a wrong password or a mistyped email all read the same.
                showError(loginError, signInProblem(error));
            } finally {
                authFlowInProgress = false;
                btn.disabled = false;
                btn.textContent = 'Log In';
            }
        });
    }

    // Resend the verification email. Firebase can only send it for a signed-in
    // user, so we sign in with the credentials already typed into the login form,
    // send the mail, then sign back out.
    if(resendLink) {
        resendLink.addEventListener('click', async (e) => {
            e.preventDefault();

            const email = document.getElementById('login-email').value.trim();
            const password = document.getElementById('login-password').value;

            if (!email || !password) {
                showError(loginError, 'Enter your email and password above, then click "Resend it".');
                return;
            }

            resendLink.textContent = 'Sending...';
            clearMessage(loginError);
            authFlowInProgress = true;

            try {
                const userCredential = await signInChecked(email, password);

                if (userCredential.user.emailVerified) {
                    // Nothing to resend, they are already good to go.
                    authFlowInProgress = false;
                    resendRow.classList.add('hidden');
                    renderAuthState(userCredential.user);
                    return;
                }

                await sendEmailVerification(userCredential.user);
                await signOut(auth);
                showError(loginError, 'Verification email sent. Check your inbox, including the spam folder.', true);
                showTestVerifyLink(email);

            } catch (error) {
                console.error("Resend verification error:", error);
                showError(loginError, signInProblem(error));
                if (auth.currentUser) await signOut(auth);
            } finally {
                authFlowInProgress = false;
                resendLink.textContent = 'Resend it';
            }
        });
    }

    // Handle Logout
    if(logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            signOut(auth).then(() => {
                if(loginForm) loginForm.reset();
                if(signupForm) signupForm.reset();
                if(resendRow) resendRow.classList.add('hidden');
            }).catch((error) => {
                console.error("Sign out error", error);
            });
        });
    }
});
