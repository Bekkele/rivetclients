// Rivet Clients: freelancer app

// Supabase project settings. Fill these in from
// Supabase → Project Settings → API.
// The publishable key is safe in front-end code because
// row-level security decides what each person can see.
// NEVER put the service_role (secret) key here.
const SUPABASE_URL = "https://keowfosmhguodrtgnabl.supabase.co";
const SUPABASE_KEY = "sb_publishable_xYc_wLN0KgcZ07xVtuz6Jw_cbjySV9s"; // sb_publishable_… (or the older "anon" key)

// ---------- Page elements ----------
const statusEl = document.getElementById("status");
const signedOutEl = document.getElementById("signed-out");
const signedInEl = document.getElementById("signed-in");
const userBarEl = document.getElementById("user-bar");
const userEmailEl = document.getElementById("user-email");
const signOutButton = document.getElementById("sign-out");
const authForm = document.getElementById("auth-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const authMessageEl = document.getElementById("auth-message");

if (!SUPABASE_URL || !SUPABASE_KEY) {
  statusEl.textContent = "Supabase isn't set up yet. Add the project URL and publishable key to app.js.";
} else {
  start();
}

function start() {
  const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  // Supabase calls this when the page loads and whenever someone signs in or out.
  // It also remembers the session in the browser, so a refresh keeps you signed in.
  let wasSignedIn = null;
  db.auth.onAuthStateChange((event, session) => {
    const isSignedIn = Boolean(session);
    showScreen(session);

    // Move keyboard focus to the new screen's heading, but only when it changes
    if (wasSignedIn !== null && wasSignedIn !== isSignedIn) {
      const screen = isSignedIn ? signedInEl : signedOutEl;
      screen.querySelector("h1").focus();
    }
    wasSignedIn = isSignedIn;
  });

  // One form, two buttons: "Sign in" and "Create account"
  authForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const action = event.submitter ? event.submitter.dataset.action : "sign-in";
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    setBusy(true);
    showMessage("");

    if (action === "sign-up") {
      const { data, error } = await db.auth.signUp({
        email,
        password,
        // Where the confirmation email's link brings you back to
        options: { emailRedirectTo: window.location.origin + window.location.pathname },
      });
      if (error) {
        showMessage(friendlyError(error), true);
      } else if (!data.session) {
        showMessage("Check your email for a link to confirm your account, then sign in here.");
      }
    } else {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) showMessage(friendlyError(error), true);
    }

    setBusy(false);
  });

  signOutButton.addEventListener("click", async () => {
    await db.auth.signOut();
    passwordInput.value = "";
  });
}

// Show the right screen for signed in or signed out
function showScreen(session) {
  statusEl.hidden = true;
  signedOutEl.hidden = Boolean(session);
  signedInEl.hidden = !session;
  userBarEl.hidden = !session;
  userEmailEl.textContent = session ? session.user.email : "";
}

// Disable the buttons while we wait for Supabase, so nobody double-clicks
function setBusy(isBusy) {
  authForm.querySelectorAll("button").forEach((button) => {
    button.disabled = isBusy;
  });
}

function showMessage(text, isError = false) {
  authMessageEl.textContent = text;
  authMessageEl.classList.toggle("error", isError);
}

// Turn Supabase's error messages into plain words
function friendlyError(error) {
  const message = error.message || "";
  if (message.includes("Invalid login credentials")) {
    return "That email and password don't match. Try again, or create an account.";
  }
  if (message.includes("Email not confirmed")) {
    return "Confirm your email first: open the link we sent you, then sign in.";
  }
  if (message.includes("already registered")) {
    return "There's already an account with that email. Sign in instead.";
  }
  return message || "Something went wrong. Try again.";
}
