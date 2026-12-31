# Security

## Report a problem

Please do not write the details of a security problem in a public issue. Open an issue that says only that you found one, and the owner
will arrange a private way to send the rest. Say which version (React, Python or both), the steps, and what someone could do with it.

Do not test on a company or trial that is not yours. Run your own instead, if you have permission to use Tote: `npm run trial` makes one
with invented data on your computer.

## How Tote protects a company

- Passwords are kept only as salted scrypt digests. 5 wrong passwords lock a login for 5 minutes.
- The session cookie cannot be read by scripts (`HttpOnly`), is not sent from other sites (`SameSite=Strict`), and away from the same
  computer travels only over HTTPS (`Secure`).
- Every request is checked for permission and branch in the store, in both versions. Hiding a button is never the only guard.
- Databases, passwords, keys and sign-in files are never kept in this repository. The database lives outside the project folder.
