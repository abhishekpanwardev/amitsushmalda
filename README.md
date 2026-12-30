# AMITSUSHMALDA setup

## A. Supabase (database)

1. Create a project at supabase.com, signing up with amitkumar.grak@gmail.com.
2. SQL Editor > New query > paste all of `supabase/schema.sql` > Run. Safe to run again.
3. Authentication > Users > Add user: amitkumar.grak@gmail.com + password, tick Auto Confirm. (Skip if done.)
4. Authentication > Sign In / Providers: turn OFF "Allow new users to sign up".
5. Project Settings > API keys: copy the Project URL, the publishable (anon) key and the secret (service_role) key.

## B. VS Code and GitHub

Install Node.js 22 or newer, Git and VS Code. Unzip, then File > Open Folder > `amitsushmalda`.
Create an empty private repository on github.com (no README). In the VS Code terminal:

    git init
    git add .
    git commit -m "First version"
    git branch -M main
    git remote add origin https://github.com/abhishekpanwardev/amitsushmalda
    git push -u origin main

Later changes: `git add .`, `git commit -m "Update"`, `git push`. Netlify redeploys by itself.

## C. Netlify

1. Add new project > Import from GitHub > choose the repository.
2. Add environment variables, then Deploy:
   - NEXT_PUBLIC_SUPABASE_URL = Project URL
   - NEXT_PUBLIC_SUPABASE_ANON_KEY = publishable (anon) key
   - SUPABASE_SECRET_KEY = secret (service_role) key. Never put this one in code or GitHub.

## D. Password reset

Supabase > Authentication > URL Configuration:

- Site URL: https://YOUR-SITE.netlify.app
- Redirect URLs: https://YOUR-SITE.netlify.app/reset

Supabase's built-in email only reaches your Supabase team members. For others to get reset emails, add your own SMTP under Authentication > Emails. Without it, set their new password in Team access > Edit.

## E. Test

Log in, add a client and a record, download the PDF. Add a "View only" person and check they cannot edit. Remove them and check they are locked out.

## Run on your computer

Copy `.env.example` to `.env.local`, fill it in, then `npm install` and `npm run dev`.
Team access needs the server function: use `npx netlify dev` for that.
