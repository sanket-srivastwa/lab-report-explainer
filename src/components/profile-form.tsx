import { useState } from "react";
import { ArrowLeft, LockKeyhole, Save } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ProfileForm({
  name,
  email,
  onSave,
}: {
  name: string;
  email: string;
  onSave: (name: string) => Promise<void>;
}) {
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Button asChild variant="link" className="px-0 text-base">
        <Link to="/my-reports">
          <ArrowLeft aria-hidden />
          Back to reports
        </Link>
      </Button>
      <h1 className="text-3xl font-semibold">My profile</h1>
      <form
        className="space-y-6 rounded-lg border border-border bg-card p-6 shadow-card"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setMessage("");
          setFailed(false);
          try {
            await onSave(value.trim());
            setValue(value.trim());
            setMessage("Profile saved.");
          } catch {
            setFailed(true);
            setMessage("Could not save your profile. Please try again.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="space-y-2">
          <label htmlFor="display-name" className="font-medium">
            Display name
          </label>
          <Input
            id="display-name"
            autoComplete="nickname"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setMessage("");
            }}
            disabled={saving}
            className="h-11 text-base"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="profile-email" className="font-medium">
            Email address
          </label>
          <Input
            id="profile-email"
            type="email"
            value={email}
            readOnly
            className="h-11 bg-muted text-base text-muted-foreground"
          />
        </div>
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          Your records are private and only visible to you.
        </p>
        <Button type="submit" disabled={saving}>
          <Save aria-hidden />
          {saving ? "Saving…" : "Save changes"}
        </Button>
        {message && (
          <p
            role={failed ? "alert" : "status"}
            className={failed ? "text-destructive" : "text-primary"}
          >
            {message}
          </p>
        )}
      </form>
    </div>
  );
}
