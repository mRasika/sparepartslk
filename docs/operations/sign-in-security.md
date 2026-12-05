# Sign-in rules

How passwords, sessions and wrong tries work, and why. These follow OWASP ASVS 5.0 level 2
(chapters 6 and 7). The password reset by email has its own page: [password-reset.md](password-reset.md).

## Passwords

| Rule | Why (ASVS) |
|---|---|
| 8 to 72 characters; any characters, spaces included; no "must have a capital/number/symbol" rules | Long passphrases are stronger than forced symbols (6.2.1, 6.2.5, 6.2.9) |
| The 3,000 most used passwords are refused (for example `password1`, `iloveyou`) | They're the first ones an attacker tries (6.2.4) |
| The person's name, the name part of their email, the business name and "sparepart(s)/sparepartslk" can't be in the password (words of 4+ letters) | They're the next ones an attacker tries (6.2.11) |
| A password found in a known data leak is refused. Only the first 5 characters of its SHA-1 hash are sent to Have I Been Pwned, never the password. If that check can't run (no internet), the password is allowed and a warning is logged | Leaked passwords are tried against every site (6.2.12) |
| The same rules apply wherever a password is chosen: setup, Add user, Set password, the reset code and Change password | No weaker way in |

`PASSWORD_BREACH_CHECK=off` turns the data-leak check off (tests, or a server with no internet). Leave it empty everywhere else.

## Changing a password

- **Change password** (the key button next to Sign out) needs the current password. Every other device is signed out (6.2.2, 6.2.3).
- When the **admin** chooses a password (Add user, or Set password for someone else), that person must choose their own the next time they sign in. Nothing else opens until they do. An admin setting their own password isn't asked again.
- 10 wrong current passwords in an hour stop the form for that login for the rest of the hour.

## Sessions

| Rule | Why (ASVS) |
|---|---|
| A session lasts **30 days**, and each day it is used pushes the end out again | The owner's decision (5 December 2026): counter computers stay signed in. See below (7.3.1, 7.3.2) |
| Signing out, a password change, Set password and turning a login off end the session on the next click | Only the person who signed in can keep using it (7.4.1, 7.4.3) |

**Accepted deviation (ASVS 7.3.1, 7.3.2).** ASVS asks for a time-out after inactivity and a fixed
maximum lifetime. The owner chose to keep 30-day sessions with no fixed maximum, so staff at the shop's
own computers don't have to sign in again. What limits the risk: Sign out, a password change, Set
password and turning a login off all end sessions at once; a session unused for 30 days ends.
To change it, edit `session.expiresIn` / `updateAge` in `src/server/better-auth.ts`.

## Wrong passwords at sign-in

| Limit | What happens |
|---|---|
| **10** wrong tries for one email **from one device** in an hour | That device is held up for that email until the hour is over. Other devices aren't affected |
| **100** wrong tries for one email **from all devices** in a day | Devices that have never signed in to that login are held up. A browser that has signed in to it before still can |
| **30** wrong tries **from one device** for any emails in an hour | That device is held up |

A successful sign-in doesn't count. Nobody can lock someone out by guessing their email from another
place (6.3.1): the shop's own computers carry a "known device" cookie for each login that signed in
there (up to 5 per browser). It holds a keyed hash, never the email.
