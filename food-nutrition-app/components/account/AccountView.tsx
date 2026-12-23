'use client';

import { useEffect, useState } from 'react';
import PlanSection from '@/components/billing/PlanSection';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import Icon from '@/components/ui/Icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch, clearCurrentUser, primeCurrentUser, refreshCurrentUser, signOut, type CurrentUser } from '@/lib/auth/client';
import { signInPath } from '@/lib/auth/next-path';
import { cn } from '@/lib/utils';
import { ACCOUNT_CARD, AccountHeading, AccountNote } from './parts';
import { userInitial } from './AccountMenu';
import HistoryView from './HistoryView';

const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Tells the shared client state who the server rendered this page for. Also used on /account/history. */
export function PrimeUser({ user }: { user: CurrentUser }) {
    useEffect(() => {
        primeCurrentUser(user);
        // Signed out in another tab: this page isn't theirs to see any more.
        const onStorage = (e: StorageEvent) => {
            if (e.key === 'md.signedIn' && e.newValue === null) window.location.replace(signInPath(window.location.pathname));
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [user]);
    return null;
}

export default function AccountView({ user: initialUser }: { user: CurrentUser }) {
    const [user, setUser] = useState(initialUser);
    const [name, setName] = useState(initialUser.displayName);
    const [saving, setSaving] = useState(false);
    const [status, setStatus] = useState('');
    const [signingOut, setSigningOut] = useState(false);

    const saveName = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setStatus('');
        try {
            const res = await apiFetch('/api/me', { method: 'PATCH', json: { displayName: name } });
            if (!res.ok) throw new Error(String(res.status));
            const body = (await res.json()) as { user: CurrentUser };
            setUser(body.user);
            setName(body.user.displayName);
            setStatus('Name saved.');
            void refreshCurrentUser();
        } catch {
            setStatus('Couldn\'t save your name. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const doSignOut = async () => {
        setSigningOut(true);
        try {
            await signOut();
            window.location.replace('/');
        } catch {
            setSigningOut(false);
            setStatus('Couldn\'t sign you out. Check your connection and try again.');
        }
    };

    return (
        <>
            <PrimeUser user={initialUser} />
            <AccountHeading lede={<>Your details, and the foods, recipes and plans you&apos;ve looked at.</>}>Your account</AccountHeading>

            <section className={ACCOUNT_CARD} aria-labelledby="profile-title">
                <h2 id="profile-title" className="sr-only">Profile</h2>
                <div className="flex items-center gap-4">
                    <span className="grid size-14 flex-none place-items-center rounded-full bg-primary-soft font-heading text-2xl font-semibold text-primary-soft-foreground" aria-hidden="true">
                        {userInitial(user)}
                    </span>
                    <div className="min-w-0">
                        {user.displayName && <p className="font-heading text-[1.375rem] leading-tight font-semibold [overflow-wrap:anywhere]">{user.displayName}</p>}
                        <p className="text-muted-foreground [overflow-wrap:anywhere]" data-testid="account-email">{user.email}</p>
                        <p className="text-[13px] text-subtle-foreground">Member since {longDate(user.createdAt)}</p>
                    </div>
                </div>
                <form className="flex flex-wrap items-end gap-3" onSubmit={saveName}>
                    <div className="flex flex-[1_1_220px] flex-col gap-1.5">
                        <Label htmlFor="display-name">Display name (optional)</Label>
                        <Input id="display-name" value={name} maxLength={60} autoComplete="name" onChange={e => setName(e.target.value)} />
                    </div>
                    <Button type="submit" variant="outline" disabled={saving || name.trim() === user.displayName}>
                        {saving ? 'Saving…' : 'Save'}
                    </Button>
                </form>
                <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-3">
                        <Button asChild variant="outline">
                            <a href="/api/account/export" download="nutrition-dictionary-account.json">Export my data</a>
                        </Button>
                        <Button type="button" variant="ghost" onClick={doSignOut} disabled={signingOut}>
                            {signingOut ? 'Signing out…' : 'Sign out'}
                        </Button>
                    </div>
                    <AccountNote>Signing out also clears your foods, recipes and plan from this browser. Anything saved to your account stays there.</AccountNote>
                    <p className="text-sm text-muted-foreground empty:hidden" role="status">{status}</p>
                </div>
            </section>

            <PlanSection initial={initialUser.plan} />

            <HistoryView />

            <section className={cn(ACCOUNT_CARD, 'gap-3 border-danger/40')} aria-labelledby="delete-title">
                <h2 id="delete-title" className="text-[1.375rem]">Delete account</h2>
                <p className="text-[15px] text-muted-foreground">
                    Permanently removes your profile and history. It can&apos;t be undone, and you can keep using the site without an account.
                    {' '}A Plus subscription is cancelled first.
                </p>
                <div className="mt-2 flex flex-wrap gap-3">
                    <DeleteDialog email={user.email} />
                </div>
            </section>
        </>
    );
}

/** "Delete my account…" and the dialog it opens. Closing it puts focus back on the button. */
function DeleteDialog({ email }: { email: string }) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState('');
    const matches = typed.trim().toLowerCase() === email.toLowerCase();

    const change = (next: boolean) => {
        if (!next) {
            setTyped('');
            setError('');
        }
        setOpen(next);
    };

    const confirm = async (e: React.FormEvent) => {
        e.preventDefault();
        setDeleting(true);
        setError('');
        try {
            const res = await apiFetch('/api/account', { method: 'DELETE', json: { confirmEmail: typed.trim() } });
            if (!res.ok) {
                // A subscription that couldn't be cancelled stops deletion, and the server says so.
                const body = (await res.json().catch(() => null)) as { code?: string; error?: string } | null;
                throw new Error(body?.code === 'subscription_cancel_failed' && body.error ? body.error : String(res.status));
            }
            clearCurrentUser();
            window.location.replace('/account/sign-in?deleted=1');
        } catch (e) {
            const message = (e as Error).message;
            setError(/^\d+$/.test(message) ? 'Your account wasn\'t deleted. Please try again.' : message);
            setDeleting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={change}>
            <DialogTrigger asChild>
                <Button type="button" variant="destructive">Delete my account…</Button>
            </DialogTrigger>
            <DialogContent showCloseButton={false} className="sm:max-w-[28rem]">
                <form onSubmit={confirm} className="flex flex-col gap-4">
                    <DialogTitle>Delete your account?</DialogTitle>
                    <Alert variant="destructive">
                        <Icon name="alert" />
                        <DialogDescription className="col-start-2 text-[15px] text-foreground">
                            This permanently deletes your profile and all your history. Export your data first if you want a copy.
                        </DialogDescription>
                    </Alert>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="delete-confirm" className="block font-semibold [overflow-wrap:anywhere]">Type <strong className="font-bold">{email}</strong> to confirm</Label>
                        <Input id="delete-confirm" value={typed} autoComplete="off" onChange={e => setTyped(e.target.value)} aria-describedby={error ? 'delete-error' : undefined} />
                    </div>
                    {error && <p id="delete-error" role="alert" className="text-sm text-danger">{error}</p>}
                    <DialogFooter className="mt-2">
                        <Button type="button" variant="ghost" onClick={() => change(false)} disabled={deleting}>Keep my account</Button>
                        <Button type="submit" variant="destructive" disabled={!matches || deleting}>
                            {deleting ? 'Deleting…' : 'Delete permanently'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
