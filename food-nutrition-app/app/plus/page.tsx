import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import PlusActions from '@/components/billing/PlusActions';
import styles from '@/components/billing/billing.module.css';
import Icon from '@/components/ui/Icon';
import { getPageUser } from '@/lib/auth/pages';
import { AI_READ_LIMITS, FREE_HISTORY_LIMIT, PRICES, TRIAL_DAYS } from '@/lib/billing/entitlements';
import { ALWAYS_FREE, FEATURE_COPY, FEATURE_ORDER } from '@/lib/billing/features';
import { loadStripeConfig } from '@/lib/billing/stripe-config';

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
        <main className={`container ${styles.page}`}>
            <header className={styles.hero}>
                <p className="eyebrow">NutritionDictionary Plus</p>
                <h1 className={styles.heroTitle}>Plan your whole week</h1>
                <p className={styles.heroText}>
                    Plus adds planning over time and AI recipe reading. Everything that&apos;s free today stays free.
                </p>
            </header>

            <PlusActions initial={plan} signedIn={Boolean(user)} billingAvailable={billingAvailable} />

            <div className={styles.columns}>
                <section className="panel" aria-labelledby="adds-title">
                    <h2 id="adds-title" className="panel-title">What Plus adds</h2>
                    <ul className={styles.list}>
                        {FEATURE_ORDER.map(f => (
                            <li key={f} className={styles.listItem}>
                                <Icon name="sparkle" />
                                <div>
                                    <p className={styles.listName}>{FEATURE_COPY[f].name}</p>
                                    <p className={styles.listWhat}>{FEATURE_COPY[f].what}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
                <section className="panel" aria-labelledby="free-title">
                    <h2 id="free-title" className="panel-title">Always free</h2>
                    <ul className={styles.freeList}>
                        {ALWAYS_FREE.map(item => <li key={item}><Icon name="check" size={16} />{item}</li>)}
                    </ul>
                    <p className={styles.note}>
                        A free account also keeps your newest {FREE_HISTORY_LIMIT} plans and recipes on every device.
                    </p>
                </section>
            </div>

            <section className="panel" aria-labelledby="faq-title">
                <h2 id="faq-title" className="panel-title">Good to know</h2>
                <div className={styles.faq} style={{ marginTop: 12 }}>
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
        </main>
    );
}
