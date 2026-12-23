import IntentLink from '@/components/ui/IntentLink';
import Icon from '@/components/ui/Icon';
import { PANEL_TITLE } from '@/components/planner/ui';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/**
 * "Plan a week" from the day plan.
 *
 * PLUS-GATE: weekPlanner (UI entry). Self-contained: wrapping this is the whole gate.
 */
export default function WeekPlanEntry() {
    return (
        <section className={cn(cardVariants({ variant: 'soft' }), 'gap-0 p-5 sm:p-6')} data-testid="week-plan-entry" aria-labelledby="week-plan-entry-title">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <div className="min-w-[220px] flex-1">
                    <h3 className={PANEL_TITLE} id="week-plan-entry-title">Plan a whole week</h3>
                    <p className="mt-1 text-[15px] text-muted-foreground">
                        Seven days from these foods and goals, with different foods on different days, leftovers for recipes, and a grocery list.
                    </p>
                </div>
                <Button asChild>
                    <IntentLink href="/plan/week" data-testid="plan-week-link">
                        <Icon name="sparkle" size={16} /> Plan a week
                    </IntentLink>
                </Button>
            </div>
        </section>
    );
}
