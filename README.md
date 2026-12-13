# CodeAlpha Social Media Platform

A mini social app built for **CodeAlpha Task 2**. Create an account, share updates, follow people, and talk in the comments.

## Features

- Account registration and login with hashed passwords and persistent sessions
- User profiles with editable bios and photo URLs
- Feed containing your posts and posts from people you follow
- Create text posts with an optional image URL
- Like and unlike posts
- Add comments to posts
- Follow and unfollow users
- People-to-follow suggestions
- SQLite persistence with foreign keys and uniqueness constraints
- Responsive layout for desktop and mobile

## Stack

- Frontend: EJS templates, HTML, CSS, and vanilla JavaScript
- Backend: Node.js and Express
- Database: SQLite via `better-sqlite3`

## Run locally

1. Install Node.js 18 or newer.
2. Install dependencies:

   ```sh
   npm install
   ```

3. Copy `.env.example` to `.env` and set a long random `SESSION_SECRET`.
4. Start the server:

   ```sh
   npm start
   ```

5. Open [http://localhost:3000](http://localhost:3000), create an account, then follow other accounts to build your feed.

The SQLite database and session store are created automatically in `data/` on first run.

## Project structure

```text
server.js             Express routes and app setup
src/database.js       SQLite schema and database initialization
src/middleware/auth.js Session user loading and route protection
src/views/            EJS pages and shared partials
public/               CSS and browser JavaScript
data/                 Local SQLite files (git-ignored)
```

## Deployment notes

Set `SESSION_SECRET`, `PORT`, and `NODE_ENV=production` in the hosting environment. Use HTTPS and a persistent disk for SQLite, or swap the database module for a managed database when deploying multiple server instances.
