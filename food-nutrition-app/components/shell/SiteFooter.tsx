import IntentLink from '@/components/ui/IntentLink';
import { getDbInfo, getMeta } from '@/lib/db';
import { LEGAL_DRAFT, LEGAL_PATHS } from '@/lib/legal';

const LINK = 'text-muted-foreground underline decoration-1 underline-offset-2 hover:text-primary';
/** Each legal link is a 44px target (a two-column grid on phones). */
const LEGAL_LINK = `${LINK} inline-flex min-h-11 items-center`;

interface MetaInfo { foodCount: number; release: string | null; downloadPage: string | null }

function latestRelease(sourcesJson: string | undefined): string | null {
    if (!sourcesJson) return null;
    try {
        const sources = JSON.parse(sourcesJson) as { release?: string }[];
        const dates = sources.map(s => s.release).filter((r): r is string => !!r).sort();
        const last = dates[dates.length - 1];
        if (!last) return null;
        const d = new Date(last.length === 7 ? `${last}-01` : last);
        return Number.isNaN(d.getTime()) ? last : d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    } catch {
        return null;
    }
}

/** What the footer says about the data. The footer is optional, so a database problem just leaves it out. */
function readMeta(): MetaInfo | null {
    try {
        const meta = getMeta();
        return {
            foodCount: getDbInfo().foodCount,
            release: latestRelease(meta?.sources),
            downloadPage: typeof meta?.download_page === 'string' ? meta.download_page : null,
        };
    } catch {
        return null;
    }
}

/**
 * Data provenance footer, e.g. "9,435 foods · USDA FoodData Central, Oct 2026".
 * Rendered on the server, so it's in the page from the first paint (no request after
 * load, no text appearing later, and no JavaScript).
 */
export default function SiteFooter() {
    const info = readMeta();
    return (
        <footer className="site-footer mx-auto mt-16 w-full max-w-(--page-default) px-4 md:px-6">
            <div className="flex flex-col gap-5 border-t border-border pt-10 pb-14 text-sm leading-relaxed text-subtle-foreground md:flex-row md:items-start md:justify-between md:gap-10">
                <div className="flex max-w-[34rem] flex-col gap-1.5">
                    <p>
                        {info?.foodCount ? `${info.foodCount.toLocaleString('en-US')} foods · ` : ''}
                        Nutrition data from{' '}
                        <a className={LINK} href={info?.downloadPage ?? 'https://fdc.nal.usda.gov/'} target="_blank" rel="noreferrer">USDA FoodData Central</a>
                        {info?.release ? `, ${info.release}` : ''} (public domain).{' '}
                        <IntentLink className={LINK} href="/methodology">How we source and match our data</IntentLink>.
                    </p>
                    <p>Nutrition values and plans are estimates for general information, not medical advice.</p>
                </div>
                {/* Washington's My Health My Data Act wants the health data policy linked from the homepage. This footer is on every page. */}
                <nav aria-label="Legal" className="md:max-w-[22rem]">
                    <ul className="grid grid-cols-2 gap-x-4 md:-mt-3 md:flex md:flex-wrap md:justify-end md:gap-x-5">
                        <li><IntentLink className={LEGAL_LINK} href={LEGAL_PATHS.privacy}>Privacy Policy</IntentLink></li>
                        <li><IntentLink className={LEGAL_LINK} href={LEGAL_PATHS.healthData}>Consumer Health Data Privacy Policy</IntentLink></li>
                        <li><IntentLink className={LEGAL_LINK} href={LEGAL_PATHS.terms}>Terms of Use</IntentLink></li>
                        {LEGAL_DRAFT && <li className="flex min-h-11 items-center">Drafts, under legal review</li>}
                    </ul>
                </nav>
            </div>
        </footer>
    );
}
