'use client';

import Icon from '@/components/ui/Icon';
import { Button } from '@/components/ui/button';
import { EYEBROW } from '@/components/planner/ui';
import { Spinner } from '@/components/ui/spinner';
import type { StepId } from '@/hooks/useStep';

export type { StepId };

export function Welcome({ onSample, onScratch, loading, error }: { onSample: () => void; onScratch: () => void; loading: boolean; error: string | null }) {
    return (
        <section className="flex flex-col items-center gap-[18px] pt-4 pb-2 text-center md:pt-10" aria-labelledby="welcome-title">
            <p className={EYEBROW}>Free · No sign-up · Uses USDA nutrition data</p>
            <h1 id="welcome-title" className="max-w-[48rem] text-[2.25rem] leading-[1.08] tracking-[-0.02em] md:text-[3.25rem]">
                Eat the foods you like and still hit your nutrition goals.
            </h1>
            <p className="max-w-[38rem] text-lg text-muted-foreground">
                Pick some foods, choose what you&apos;re aiming for, and NutritionDictionary works out how much of each to eat,
                in grams and everyday servings.
            </p>
            <div className="mt-2 flex w-full flex-wrap justify-center gap-3 max-[560px]:flex-col">
                <Button type="button" size="lg" onClick={onSample} disabled={loading}>
                    {loading ? <><Spinner /> Building a sample day…</> : <><Icon name="sparkle" /> Try a sample day</>}
                </Button>
                <Button type="button" size="lg" variant="outline" onClick={onScratch}>
                    Start with my own foods <Icon name="arrowRight" size={16} />
                </Button>
            </div>
            {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
            <div className="mt-6 grid w-full max-w-[60rem] gap-3 text-left sm:grid-cols-3 sm:gap-4" aria-label="How it works">
                {[
                    ['1', 'Pick foods', 'Search thousands of USDA foods.'],
                    ['2', 'Set goals', 'Use a preset or make your own.'],
                    ['3', 'Get your plan', 'Amounts for the whole day.'],
                ].map(([n, t, d]) => (
                    <div className="flex items-start gap-3.5 rounded-xl border border-border bg-surface-2 p-5" key={n}>
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary-soft-foreground tabular-nums">{n}</span>
                        <span className="flex flex-col gap-1 text-[15px] text-muted-foreground">
                            <strong className="font-heading text-xl font-semibold text-foreground">{t}</strong>{d}
                        </span>
                    </div>
                ))}
            </div>
        </section>
    );
}

interface StepperProps {
    step: StepId;
    onStep: (s: StepId) => void;
    foodsCount: number;
    goalsLabel: string;
    planLabel: string;
    planDone: boolean;
}

export function Stepper({ step, onStep, foodsCount, goalsLabel, planLabel, planDone }: StepperProps) {
    const steps: { id: StepId; title: string; sub: string; done: boolean }[] = [
        { id: 'foods', title: 'Pick foods', sub: foodsCount ? `${foodsCount} chosen` : 'Nothing yet', done: foodsCount > 0 },
        { id: 'goals', title: 'Set goals', sub: goalsLabel, done: foodsCount > 0 && step !== 'foods' },
        { id: 'plan', title: 'Your plan', sub: planLabel, done: planDone },
    ];
    return (
        <nav className="my-6 first:mt-0 md:my-8 md:first:mt-0" aria-label="Steps">
            <ol className="grid grid-cols-3 gap-2 sm:gap-3">
                {steps.map((s, i) => (
                    <li key={s.id} className="min-w-0">
                        <button type="button" aria-current={step === s.id ? 'step' : undefined}
                            data-done={s.done && step !== s.id} onClick={() => onStep(s.id)}
                            className="group/step flex min-h-14 w-full items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-input aria-[current=step]:border-primary aria-[current=step]:ring-[3px] aria-[current=step]:ring-primary-soft max-[560px]:flex-col max-[560px]:gap-1 max-[560px]:px-2 max-[560px]:py-2 max-[560px]:text-center">
                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] font-bold text-muted-foreground tabular-nums group-data-[done=true]/step:bg-success-soft group-data-[done=true]/step:text-success group-aria-[current=step]/step:bg-primary group-aria-[current=step]/step:text-primary-foreground" aria-hidden="true">
                                {s.done && step !== s.id ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
                            </span>
                            <span className="flex min-w-0 flex-col">
                                <span className="text-[15px] font-bold leading-snug max-[560px]:text-[13px]">{s.title}</span>
                                <span className="truncate text-[13px] text-subtle-foreground max-[560px]:hidden">{s.sub}</span>
                            </span>
                        </button>
                    </li>
                ))}
            </ol>
        </nav>
    );
}

interface ActionBarProps {
    step: StepId;
    foodsCount: number;
    goalsLabel: string;
    goalsCount: number;
    planning: boolean;
    onMakePlan: () => void;
    onNext: () => void;
    onBack: () => void;
}

export function ActionBar({ step, foodsCount, goalsLabel, goalsCount, planning, onMakePlan, onNext, onBack }: ActionBarProps) {
    // Nothing to act on yet on step 1: keep the welcome and starting points uncovered.
    if (step === 'plan' || (step === 'foods' && foodsCount === 0)) return null;
    const canPlan = foodsCount > 0;
    return (
        // `action-bar`: the shell gives the footer room for it (globals.css).
        <div className="action-bar fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/90 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] shadow-[0_-6px_24px_color-mix(in_srgb,var(--foreground)_7%,transparent)] backdrop-blur-md print:hidden"
            role="region" aria-label="Next step">
            <div className="page-wide flex items-center gap-3">
                <div className="min-w-0 flex-1 text-sm">
                    <strong className="font-bold">{foodsCount} {foodsCount === 1 ? 'food' : 'foods'}</strong> · {goalsCount} goals
                    <span className="block truncate text-[13px] text-subtle-foreground">{canPlan ? goalsLabel : 'Add at least one food to make a plan'}</span>
                </div>
                {step === 'foods'
                    ? <Button type="button" variant="outline" className="max-[560px]:hidden" onClick={onNext} disabled={!canPlan}>Set goals <Icon name="arrowRight" size={16} /></Button>
                    : <Button type="button" variant="outline" className="max-[560px]:hidden" onClick={onBack}><Icon name="arrowLeft" size={16} /> Foods</Button>}
                <Button type="button" size="lg" className="max-sm:h-12 max-sm:px-5" onClick={onMakePlan} disabled={!canPlan || planning}>
                    {planning ? <><Spinner /> Planning…</> : <>Make my plan</>}
                </Button>
            </div>
        </div>
    );
}
