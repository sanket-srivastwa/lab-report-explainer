# Lab Report Explainer

Using my connected Supabase project, create these tables and policies.

Table reports:

id uuid primary key default gen_random_uuid(),

user_id uuid references auth.users not null,

member_id uuid,

file_path text,

lab_name text,

report_date date,

status text default 'uploaded',

created_at timestamptz default now()

Table results:

id uuid primary key default gen_random_uuid(),

report_id uuid references reports on delete cascade,

test_name text, value_raw text, value_numeric numeric, unit text,

ref_low numeric, ref_high numeric,

status text,          -- green, yellow, red, needs_review

confidence numeric,

explanation jsonb

Table critical_thresholds:

test_name text primary key, low numeric, high numeric, source text

Row Level Security:

- Enable RLS on reports and results.

- reports: users can select, insert, update and delete only rows where user_id = auth.uid().

- results: users can only access rows whose report belongs to them.

- critical_thresholds: read-only for logged-in users.

Create a private Storage bucket "reports". Users can only read and upload files in a folder named with their own user id.

Do not build any UI yet.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://lab-report-explainer.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/08dfe614-182d-4cb2-8b35-9995717bbc7d).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
