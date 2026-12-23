import type { SkeletonKind } from '@/lib/navigation-ux';

/**
 * Loading skeletons for the pages that read the database, shown by NavigationEffects
 * over the old page when the next one takes a moment to arrive. Each is shaped like the
 * Vine-theme page it stands in for (the column widths of PageContainer, the hero, the
 * cards), so the page arrives where the skeleton was. No spinners; the shimmer stops for
 * anyone who prefers reduced motion. Styles: .sk, .sk-surface, .sk-soft in globals.css.
 *
 * These are only ever drawn in the browser, during a client-side page change: the server's
 * HTML for every page is the full page, so search engines and visitors without JavaScript
 * get the content itself (a loading.tsx would put a skeleton there instead).
 */
const Bar = ({ w, h = 14, className = '' }: { w: number | string; h?: number; className?: string }) => (
    <span className={`sk ${className}`} style={{ width: w, height: h }} />
);

function Breadcrumb({ levels }: { levels: number }) {
    return (
        <div className="flex min-h-5 flex-wrap items-center gap-2">
            {Array.from({ length: levels }, (_, i) => <Bar key={i} w={i === levels - 1 ? 110 : 56} h={13} />)}
        </div>
    );
}

function Title({ w, sub }: { w: string; sub?: string }) {
    return (
        <div className="flex flex-col gap-3">
            <Bar w={w} h={44} className="rounded-xl" />
            {sub && <Bar w={sub} h={20} />}
        </div>
    );
}

function Home() {
    return (
        <div className="page-reading flex flex-col gap-14 pt-16 pb-16 md:pt-24">
            <div className="flex flex-col items-center gap-4">
                <Bar w={240} h={14} />
                <Bar w="min(520px, 88%)" h={56} className="rounded-2xl" />
                <Bar w="min(560px, 92%)" h={18} />
                <Bar w="min(420px, 70%)" h={18} />
                <div className="mt-3 flex w-full gap-2.5">
                    <span className="sk-surface h-14 flex-1 rounded-full" />
                    <span className="sk h-14 w-28" />
                </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {Array.from({ length: 3 }, (_, i) => <span key={i} className="sk-soft h-28" />)}
            </div>
        </div>
    );
}

function FoodPage() {
    return (
        <div className="page-reading flex flex-col gap-7 pt-10 pb-16 md:pt-14">
            <Breadcrumb levels={3} />
            <Title w="min(360px, 75%)" sub="min(300px, 60%)" />
            <div className="flex flex-wrap items-end gap-3.5">
                <span className="sk-surface h-11 w-56 rounded-md" />
                <span className="sk-surface h-11 w-36 rounded-md" />
                <Bar w={120} h={26} className="ml-auto" />
            </div>
            <div className="sk-surface flex flex-col gap-5 p-6">
                <div className="flex items-baseline justify-between gap-3"><Bar w={180} h={24} /><Bar w={90} h={36} className="rounded-xl" /></div>
                {Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className="grid grid-cols-[minmax(90px,160px)_minmax(0,1fr)_56px] items-center gap-3.5">
                        <Bar w="80%" h={14} />
                        <Bar w="100%" h={10} />
                        <Bar w="100%" h={14} />
                    </div>
                ))}
            </div>
            <span className="sk-soft h-36" />
        </div>
    );
}

function FoodList() {
    return (
        <div className="page-reading flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <Breadcrumb levels={3} />
            <Title w="min(440px, 80%)" sub="min(520px, 90%)" />
            <div className="flex flex-col gap-3.5">
                {Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className="sk-surface flex items-center justify-between gap-4 px-6 py-5">
                        <div className="flex flex-1 flex-col gap-2.5">
                            <Bar w={`${50 + ((i * 17) % 30)}%`} h={18} />
                            <div className="flex gap-2"><Bar w={110} h={22} /><Bar w={90} h={22} /></div>
                            <Bar w="55%" h={13} />
                        </div>
                        <Bar w={64} h={30} className="rounded-xl" />
                    </div>
                ))}
            </div>
        </div>
    );
}

function LinkIndex() {
    return (
        <div className="page-default flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <Breadcrumb levels={2} />
            <Title w="min(420px, 75%)" />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 18 }, (_, i) => <span key={i} className="sk-surface h-12 rounded-lg" />)}
            </div>
        </div>
    );
}

function Account() {
    return (
        <div className="page-reading flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <Title w="min(300px, 70%)" sub="min(460px, 85%)" />
            <span className="sk-surface h-64" />
            <span className="sk-surface h-44" />
        </div>
    );
}

const SKELETONS: Record<SkeletonKind, () => React.ReactElement> = {
    home: Home,
    food: FoodPage,
    'food-list': FoodList,
    'link-index': LinkIndex,
    account: Account,
};

export default function PageSkeleton({ kind }: { kind: SkeletonKind }) {
    const Skeleton = SKELETONS[kind];
    return <Skeleton />;
}
