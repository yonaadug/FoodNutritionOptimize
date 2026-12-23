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
        <div className="page-reading flex flex-col gap-14 pt-14 pb-16 md:pt-24">
            <div className="flex flex-col items-center gap-[18px]">
                <Bar w={240} h={14} />
                <Bar w="min(520px, 88%)" h={56} className="rounded-2xl" />
                <div className="flex w-full flex-col items-center gap-2.5">
                    <Bar w="min(520px, 92%)" h={18} />
                    <Bar w="min(400px, 70%)" h={18} />
                </div>
                <div className="mt-3.5 flex w-full gap-2.5">
                    <span className="sk-surface h-14 flex-1 rounded-full" />
                    <span className="sk h-14 w-32" />
                </div>
            </div>
            <div className="flex flex-col gap-12">
                <div className="flex flex-col gap-4">
                    <Bar w={170} h={26} className="rounded-lg" />
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {Array.from({ length: 6 }, (_, i) => <span key={i} className="sk-surface h-36 rounded-xl" />)}
                    </div>
                </div>
                {[18, 12].map((count, row) => (
                    <div key={row} className="flex flex-col gap-3">
                        <div className="flex items-baseline justify-between"><Bar w={200} h={26} className="rounded-lg" /><Bar w={110} h={16} /></div>
                        <div className="flex flex-wrap gap-2">
                            {Array.from({ length: count }, (_, i) => <span key={i} className="sk-surface h-10 rounded-full" style={{ width: 84 + ((i * 37) % 60) }} />)}
                        </div>
                    </div>
                ))}
                <div className="sk-soft flex flex-wrap items-center justify-between gap-4 p-6">
                    <div className="flex flex-1 flex-col gap-2.5"><Bar w={220} h={24} className="rounded-lg" /><Bar w="85%" h={15} /></div>
                    <Bar w={110} h={20} />
                </div>
            </div>
        </div>
    );
}

function FoodPage() {
    return (
        <div className="page-reading flex flex-col gap-7 pt-10 pb-16 md:pt-14">
            <Breadcrumb levels={3} />
            <div className="flex flex-col gap-3">
                <Bar w="min(260px, 60%)" h={52} className="rounded-2xl" />
                <Bar w="min(300px, 70%)" h={24} />
                <Bar w={120} h={26} />
            </div>
            <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap gap-2.5">
                    <Bar w={164} h={44} />
                    <span className="sk-soft h-11 w-44 rounded-full" />
                    <span className="sk-surface h-11 w-30 rounded-full" />
                    <span className="sk-surface h-11 w-24 rounded-full" />
                </div>
                <Bar w="min(600px, 95%)" h={13} />
            </div>
            <div className="flex flex-wrap items-end gap-3.5">
                <div className="flex flex-col gap-1.5"><Bar w={110} h={13} /><span className="sk-surface h-11 w-[22rem] max-w-[80vw] rounded-md" /></div>
                <div className="flex flex-col gap-1.5"><Bar w={80} h={13} /><span className="sk-surface h-11 w-64 max-w-[60vw] rounded-md" /></div>
            </div>
            <div className="sk-surface flex flex-col gap-5 p-6">
                <div className="flex items-baseline justify-between gap-3"><Bar w={200} h={26} className="rounded-lg" /><Bar w={90} h={40} className="rounded-xl" /></div>
                <Bar w={70} h={13} />
                {Array.from({ length: 3 }, (_, i) => (
                    <div key={i} className="grid grid-cols-[minmax(90px,180px)_minmax(0,1fr)_64px_48px] items-center gap-3.5">
                        <Bar w="70%" h={15} />
                        <Bar w="100%" h={10} />
                        <Bar w="100%" h={15} />
                        <Bar w="100%" h={15} />
                    </div>
                ))}
            </div>
            <span className="sk-surface h-96 rounded-xl" />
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

/** Sign-in and its email-link step: one centred card, 512px wide. */
function SignIn() {
    return (
        <div className="page-reading flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <div className="sk-surface mx-auto flex w-full max-w-[32rem] flex-col gap-5 p-8">
                <Bar w="45%" h={34} className="rounded-xl" />
                <div className="flex flex-col gap-2"><Bar w="95%" h={16} /><Bar w="70%" h={16} /></div>
                <Bar w="50%" h={22} className="mt-2 rounded-lg" />
                {Array.from({ length: 3 }, (_, i) => <div key={i} className="flex items-center gap-3"><span className="sk-soft size-5 rounded-md" /><Bar w={`${70 - i * 15}%`} h={15} /></div>)}
                <span className="sk-soft h-40 rounded-lg" />
                <Bar w={120} h={14} />
                <span className="sk-soft h-11 rounded-md" />
                <Bar w="100%" h={52} />
            </div>
        </div>
    );
}

const SKELETONS: Record<SkeletonKind, () => React.ReactElement> = {
    home: Home,
    food: FoodPage,
    'food-list': FoodList,
    'link-index': LinkIndex,
    account: Account,
    'sign-in': SignIn,
};

export default function PageSkeleton({ kind }: { kind: SkeletonKind }) {
    const Skeleton = SKELETONS[kind];
    return <Skeleton />;
}
