import { Fragment } from 'react';
import { FOOD_MOLECULES, PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';
import IntentLink from '@/components/ui/IntentLink';
import {
    CONTACT_EMAIL, formatLegalDate, LEGAL_DRAFT, LEGAL_EFFECTIVE_DATE, LEGAL_PATHS, POLICY_TITLES, POLICY_VERSIONS, type PolicyKey,
} from '@/lib/legal';
import DraftNote from './DraftNote';
import Breadcrumb from '@/components/ui/breadcrumb';
import { PROSE } from './prose';

/**
 * The frame every legal page shares: title, effective date and version, the draft note
 * while LEGAL_DRAFT is on, a table of contents, and links to the other two documents.
 * Everything variable comes from lib/legal.ts.
 */

export interface Section {
    id: string;
    title: string;
}

/** A placeholder from lib/legal.ts, marked so it stands out while it's unfilled. */
export function Placeholder({ children }: { children: string }) {
    return children.startsWith('[')
        ? <span className="rounded-sm bg-chip px-1 font-mono text-[0.88em] text-chip-foreground [overflow-wrap:anywhere]">{children}</span>
        : <>{children}</>;
}

/** A note for the reviewing lawyer. Hidden once LEGAL_DRAFT is off. */
export function LawyerNote({ title = 'For the lawyer', children }: { title?: string; children: React.ReactNode }) {
    if (!LEGAL_DRAFT) return null;
    return (
        <aside
            className="my-5 rounded-lg border border-dashed border-input px-5 py-4 text-[15px] leading-normal [&_li]:my-1 [&_ul]:mt-0 [&_ul]:mb-0 [&>p+p]:mt-2"
            aria-label={title}
        >
            <p className="mb-1.5 font-bold">{title} (shown only in the draft)</p>
            {children}
        </aside>
    );
}

export function Summary({ children }: { children: React.ReactNode }) {
    return (
        <div className="rounded-xl border border-primary/25 bg-primary-soft px-5 py-4 text-[16px] leading-relaxed text-primary-soft-foreground md:px-6 [&_li]:my-1.5 [&_li::marker]:text-primary-soft-foreground">
            {children}
        </div>
    );
}

export function Mail() {
    return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}

export default function LegalPage({ policy, sections, intro, children }: {
    policy: PolicyKey;
    sections: Section[];
    intro?: React.ReactNode;
    children: React.ReactNode;
}) {
    const others = (Object.keys(LEGAL_PATHS) as PolicyKey[]).filter(k => k !== policy);
    return (
        <PageContainer className="flex flex-col gap-8 pt-10 pb-16 md:pt-14">
            <PageDecor vine="right" molecules={FOOD_MOLECULES} />
            <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: POLICY_TITLES[policy] }]} />
            <article className="flex flex-col gap-6" aria-labelledby="legal-title">
                <header className="flex flex-col gap-3">
                    <h1 id="legal-title" className="text-[2.5rem] leading-[1.05] tracking-[-0.02em] md:text-[3.25rem]">{POLICY_TITLES[policy]}</h1>
                    <p className="text-[15px] text-muted-foreground">
                        Effective {formatLegalDate(LEGAL_EFFECTIVE_DATE)} · Version <span data-testid="legal-version">{POLICY_VERSIONS[policy]}</span>
                    </p>
                </header>
                <DraftNote />
                {intro}
                <nav className="rounded-xl border border-border bg-surface-2 px-5 py-4 text-[15px] md:px-6" aria-label="On this page">
                    <strong className="font-heading text-lg font-semibold">On this page</strong>
                    <ol className="mt-2 list-decimal gap-x-8 pl-5 marker:text-subtle-foreground sm:columns-2">
                        {sections.map(s => (
                            <li key={s.id} className="break-inside-avoid">
                                <a href={`#${s.id}`} className="inline-flex min-h-11 items-center text-primary underline-offset-2 hover:text-primary-hover hover:underline">{s.title}</a>
                            </li>
                        ))}
                    </ol>
                </nav>
                <div className={PROSE}>{children}</div>
                <p className="border-t border-border pt-5 text-[15px] text-muted-foreground">
                    See also: {others.map((k, i) => (
                        <Fragment key={k}>{i > 0 && ' · '}<IntentLink href={LEGAL_PATHS[k]}>{POLICY_TITLES[k]}</IntentLink></Fragment>
                    ))}. Questions: <Mail />.
                </p>
            </article>
        </PageContainer>
    );
}
