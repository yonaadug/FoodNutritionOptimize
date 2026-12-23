import type { Metadata } from 'next';
import PricingPlans from '@/components/billing/PricingPlans';
import { PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';
import { Card } from '@/components/ui/card';
import Icon from '@/components/ui/Icon';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getPageUser } from '@/lib/auth/pages';
import { AI_READ_LIMITS, PRICES, TRIAL_DAYS } from '@/lib/billing/entitlements';
import { COLUMNS, COMPARISON, FAQ, type Cell } from '@/lib/billing/pricing';
import { loadStripeConfig } from '@/lib/billing/stripe-config';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'Pricing',
    description: `NutritionDictionary is free to use. Plus (${PRICES.month.label}/month or ${PRICES.year.label}/year, with a ${TRIAL_DAYS}-day free trial) adds a week planner with a grocery list, `
        + `a contaminant check across a whole plan, up to ${AI_READ_LIMITS.plus.limit} AI recipe reads a month and all your saved plans on every device.`,
    alternates: { canonical: '/pricing' },
};

function CellValue({ value }: { value: Cell }) {
    if (value === true) {
        return <><Icon name="check" size={18} className="inline text-success" /><span className="sr-only">Included</span></>;
    }
    if (value === false) {
        return <><span aria-hidden="true" className="text-subtle-foreground">—</span><span className="sr-only">Not included</span></>;
    }
    return <span className="text-[14px] leading-snug">{value}</span>;
}

/** /pricing: what's free, what Plus adds, the limits, and the way in. Replaces /plus (a permanent redirect, next.config.js). */
export default async function PricingPage() {
    const user = await getPageUser();
    const plan = user?.plan ?? null;
    const billingAvailable = plan ? plan.billingAvailable : loadStripeConfig().ok;

    return (
        <PageContainer className="flex flex-col gap-10 pt-14 pb-16 md:gap-12 md:pt-24">
            <PageDecor />
            <header className="flex flex-col items-center gap-[18px] text-center">
                <p className="text-[13px] font-bold tracking-[0.12em] text-eyebrow uppercase">Pricing</p>
                <h1 className="text-5xl leading-[1.05] tracking-[-0.02em] text-balance md:text-[3.5rem]">Free to use. Plus to plan ahead.</h1>
                <p className="max-w-[35rem] text-lg text-muted-foreground">
                    Food pages, contaminant meters and the one-day planner are free for everyone. Plus adds the week, AI recipe reading and all your saved plans.
                </p>
            </header>

            <PricingPlans initial={plan} signedIn={Boolean(user)} billingAvailable={billingAvailable} />

            <Card asChild className="gap-4 px-0 pb-3">
                <section aria-labelledby="included-title">
                    <h2 id="included-title" className="px-6 text-[1.375rem] md:px-7">What&apos;s included</h2>
                    {/* Phones: one block per feature, with the three plans side by side under it. */}
                    <ul className="flex flex-col sm:hidden" data-testid="included-list">
                        {COMPARISON.map(row => (
                            <li key={row.feature} className="flex flex-col gap-2 border-t border-border px-6 py-3.5">
                                <p>
                                    <span className="block text-[15px] font-semibold">{row.feature}</span>
                                    {row.note && <span className="block text-[13px] text-subtle-foreground">{row.note}</span>}
                                </p>
                                <dl className="grid grid-cols-3 gap-3">
                                    {COLUMNS.map(c => (
                                        <div key={c.key} className="flex flex-col gap-0.5">
                                            <dt className="text-[13px] font-bold text-subtle-foreground">{c.label}</dt>
                                            <dd><CellValue value={row[c.key]} /></dd>
                                        </div>
                                    ))}
                                </dl>
                            </li>
                        ))}
                    </ul>
                    <div className="hidden sm:block">
                        <Table className="table-fixed">
                            <colgroup>
                                <col className="w-[40%]" />
                                <col className="w-[20%]" />
                                <col className="w-[20%]" />
                                <col className="w-[20%]" />
                            </colgroup>
                            <TableHeader>
                                <TableRow>
                                    <TableHead scope="col" className="pl-6 md:pl-7"><span className="sr-only">Feature</span></TableHead>
                                    {COLUMNS.map(c => <TableHead key={c.key} scope="col" className="text-center whitespace-normal last:pr-6 md:last:pr-7">{c.label}</TableHead>)}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {COMPARISON.map(row => (
                                    <TableRow key={row.feature}>
                                        <TableHead scope="row" className="py-3 pl-6 align-top whitespace-normal md:pl-7">
                                            <span className="block text-[15px] font-semibold text-foreground">{row.feature}</span>
                                            {row.note && <span className="block text-[13px] font-normal text-subtle-foreground">{row.note}</span>}
                                        </TableHead>
                                        {COLUMNS.map(c => (
                                            <TableCell key={c.key} className="py-3 text-center align-top whitespace-normal last:pr-6 md:last:pr-7">
                                                <CellValue value={row[c.key]} />
                                            </TableCell>
                                        ))}
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </section>
            </Card>

            <Card asChild className="gap-5 p-6 md:p-7">
                <section aria-labelledby="faq-title">
                    <h2 id="faq-title" className="text-[1.375rem]">Questions</h2>
                    <div className="flex flex-col gap-5 text-[15px] text-muted-foreground">
                        {FAQ.map(item => (
                            <div key={item.q}>
                                <h3 className="mb-1 font-sans text-base font-bold text-foreground">{item.q}</h3>
                                <p>{item.a}</p>
                            </div>
                        ))}
                    </div>
                </section>
            </Card>
        </PageContainer>
    );
}
