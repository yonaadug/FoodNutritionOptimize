import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import PlusActions from '@/components/billing/PlusActions';
import { PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';
import { cardVariants } from '@/components/ui/card';
import Icon from '@/components/ui/Icon';
import { getPageUser } from '@/lib/auth/pages';
import { AI_READ_LIMITS, FREE_HISTORY_LIMIT, PRICES, TRIAL_DAYS } from '@/lib/billing/entitlements';
import { ALWAYS_FREE, FEATURE_COPY, FEATURE_ORDER } from '@/lib/billing/features';
import { loadStripeConfig } from '@/lib/billing/stripe-config';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'Plus',
    description: `NutritionDictionary Plus: a week planner with a grocery list, a contaminant check across a whole plan, ${AI_READ_LIMITS.plus.limit} AI recipe reads a month (photos and tricky pasted recipes) and all your saved plans on every device. ${PRICES.month.label}/month or ${PRICES.year.label}/year.`,
    alternates: { canonical: '/plus' },
};

export default async function PlusPage() {
    const user = await getPageUser();
    const plan = user?.plan ?? null;
    const billingAvailable = plan ? plan.billingAvailable : loadStripeConfig().ok;

    return (
        <PageContainer className="flex flex-col gap-8 pt-14 pb-16 md:gap-10 md:pt-24">
            <PageDecor />
            <header className="flex flex-col items-center gap-[18px] text-center">
                <p className="text-[13px] font-bold tracking-[0.12em] text-eyebrow uppercase">NutritionDictionary Plus</p>
                <h1 className="text-5xl leading-[1.05] tracking-[-0.02em] md:text-[3.5rem]">Plan your whole week</h1>
                <p className="max-w-[35rem] text-lg text-muted-foreground">
                    Plus adds planning over time and AI recipe reading. Everything that&apos;s free today stays free.
                </p>
            </header>

            <PlusActions initial={plan} signedIn={Boolean(user)} billingAvailable={billingAvailable} />

            <div className="grid items-start gap-5 md:grid-cols-[3fr_2fr]">
                <section className={cn(cardVariants(), 'gap-5 p-6')} aria-labelledby="adds-title">
                    <h2 id="adds-title" className="text-[1.375rem]">What Plus adds</h2>
                    <ul className="flex flex-col gap-4">
                        {FEATURE_ORDER.map(f => (
                            <li key={f} className="flex items-start gap-3">
                                <span className="grid size-8 flex-none place-items-center rounded-full bg-primary-soft text-primary-soft-foreground">
                                    <Icon name="sparkle" size={16} />
                                </span>
                                <div className="flex flex-col gap-0.5">
                                    <p className="font-bold">{FEATURE_COPY[f].name}</p>
                                    <p className="text-[15px] text-muted-foreground">{FEATURE_COPY[f].what}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
                <section className={cn(cardVariants({ variant: 'soft' }), 'gap-4 p-6')} aria-labelledby="free-title">
                    <h2 id="free-title" className="text-[1.375rem]">Always free</h2>
                    <ul className="flex flex-col gap-2.5 text-[15px]">
                        {ALWAYS_FREE.map(item => (
                            <li key={item} className="flex items-start gap-2.5">
                                <Icon name="check" size={16} className="mt-1 flex-none text-success" />{item}
                            </li>
                        ))}
                    </ul>
                    <p className="text-sm text-subtle-foreground">
                        A free account also keeps your newest {FREE_HISTORY_LIMIT} plans and recipes on every device.
                    </p>
                </section>
            </div>

            <section className={cn(cardVariants(), 'gap-5 p-6 md:p-7')} aria-labelledby="faq-title">
                <h2 id="faq-title" className="text-[1.375rem]">Good to know</h2>
                <div className="flex flex-col gap-5 text-[15px] text-muted-foreground [&_h3]:mb-1 [&_h3]:font-sans [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-foreground">
                    <div>
                        <h3>How does the trial work?</h3>
                        <p>
                            Every new account gets {TRIAL_DAYS} days of Plus, with no card: the week planner, the whole-plan contaminant check and all your saved plans.
                            When it ends you move to the free plan. Nothing is charged unless you subscribe.
                        </p>
                    </div>
                    <div>
                        <h3>Why isn&apos;t AI recipe reading in the trial?</h3>
                        <p>
                            Every AI read costs us money, so reading recipe photos, and pasted recipes our built-in reader isn&apos;t sure of, comes with a paid subscription:
                            up to {AI_READ_LIMITS.plus.limit} a month. Pasted recipes our built-in reader handles stay free for everyone.
                            We only read recipes and food: other photos are turned away.
                        </p>
                    </div>
                    <div>
                        <h3>What happens to my plans if I stop?</h3>
                        <p>
                            Nothing is deleted. The free plan shows your newest {FREE_HISTORY_LIMIT} plans and recipes, and the rest come back if you subscribe again.
                            Your data export always includes everything.
                        </p>
                    </div>
                    <div>
                        <h3>How do I cancel?</h3>
                        <p>
                            Open <IntentLink href="/account">your account</IntentLink> and choose Manage subscription. You keep Plus until the end of the period you paid for.
                            Payments and receipts are handled by Stripe.
                        </p>
                    </div>
                </div>
            </section>
        </PageContainer>
    );
}
