---
type: new
---

## An account given a temporary password chooses its own first

An account can be marked to change its password at the next sign-in. Signed in with that temporary password, the person lands on a page that asks for it once more and for a new password, and reaches nothing else until it is saved: the dashboard, the onboarding, the API and the dashboard's actions all refuse the session meanwhile, and saving signs out every other device. Reusing the temporary password is refused. Signing in instead with an email code, an email link, Google or a passkey opens the account straight away and deletes the temporary password, as does a password reset by email code: nobody can sign in with it afterwards, and a password can be set again later from the account page. API keys and OAuth connections are not affected.

Self-hosting: migration `0120` adds `users.must_change_password`, false for every existing account. To hand someone an account with a password you chose, give the account that password, then set the column to true, for instance `UPDATE users SET must_change_password = true WHERE email = 'person@example.com';`. No sign-in screen or API call can set it.
