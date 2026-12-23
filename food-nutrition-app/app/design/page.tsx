import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SearchIcon } from 'lucide-react';
import PageContainer from '@/components/shell/PageContainer';
import { PageDecor, HOME_MOLECULES } from '@/components/decor';
import IntentLink from '@/components/ui/IntentLink';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Meter, MeterRow } from '@/components/ui/meter';
import { Spinner } from '@/components/ui/spinner';
import Icon from '@/components/ui/Icon';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { UpgradeCard } from '@/components/ui/upgrade-card';

/**
 * The theme's components on one page, for people building pages (docs/design/COMPONENTS.md).
 * Not part of the site: a 404 unless the server runs with DESIGN_PREVIEW=1.
 */
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Design reference', robots: { index: false, follow: false } };

const ROWS = [
    { name: 'Vitamin B12', amount: '1.1 mcg', dv: 46 },
    { name: 'Selenium', amount: '19 mcg', dv: 35 },
    { name: 'Protein', amount: '14 g', dv: 28 },
    { name: 'Vitamin D †', amount: '0.8 mcg', dv: 4 },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-4">
            <h2 className="text-2xl">{title}</h2>
            {children}
        </section>
    );
}

export default function DesignPage() {
    if (process.env.DESIGN_PREVIEW !== '1') notFound();
    return (
        <PageContainer className="flex flex-col gap-12 pt-14 pb-16">
            <PageDecor vine="left" molecules={HOME_MOLECULES} />
            <header className="flex flex-col items-center gap-4 text-center">
                <p className="text-[13px] font-bold tracking-[0.12em] text-eyebrow uppercase">The Vine theme</p>
                <h1 className="text-5xl md:text-6xl">Design reference</h1>
                <p className="max-w-[35rem] text-lg text-muted-foreground">Every shared component, in the theme. Toggle dark mode in the header to check both.</p>
                <form role="search" className="mt-2 flex w-full flex-wrap gap-2.5" action="/">
                    <label htmlFor="design-q" className="sr-only">Search foods</label>
                    <Input id="design-q" name="q" type="search" defaultValue="cod" className="h-14 flex-[1_1_280px] rounded-full px-5 text-lg" />
                    <Button type="submit" size="lg">Search</Button>
                </form>
            </header>

            <Section title="Buttons">
                <div className="flex flex-wrap items-center gap-3">
                    <Button>Default</Button>
                    <Button variant="outline">Outline</Button>
                    <Button variant="soft">Soft</Button>
                    <Button variant="secondary">Secondary</Button>
                    <Button variant="ghost">Ghost</Button>
                    <Button variant="link">Link</Button>
                    <Button variant="destructive">Delete</Button>
                    <Button disabled>Disabled</Button>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button size="sm">Small</Button>
                    <Button size="lg">Large</Button>
                    <Button size="icon" variant="outline" aria-label="Search"><SearchIcon /></Button>
                    <Button asChild variant="outline"><IntentLink href="/plan">A link: Plan a day</IntentLink></Button>
                </div>
            </Section>

            <Section title="Badges and chips">
                <div className="flex flex-wrap gap-2">
                    <Badge>USDA Foundation</Badge>
                    <Badge variant="secondary">Finfish and shellfish</Badge>
                    <Badge variant="outline">Outline</Badge>
                    <Badge variant="solid">Plus</Badge>
                    <Badge variant="success">Met</Badge>
                    <Badge variant="warning">Low</Badge>
                    <Badge variant="destructive">Over the limit</Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Chip>Vegetables</Chip>
                    <Chip aria-pressed="true">Fruits</Chip>
                    <Chip variant="neutral">Neutral</Chip>
                    <Chip variant="soft">Soft</Chip>
                    <Chip asChild><IntentLink href="/nutrients/vitamin-d">Vitamin D</IntentLink></Chip>
                </div>
            </Section>

            <Section title="Form controls">
                <div className="grid gap-5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="d-email">Email</Label>
                        <Input id="d-email" type="email" placeholder="you@example.com" />
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="d-type">Type (native select)</Label>
                        <NativeSelect id="d-type" wrapperClassName="w-full">
                            <NativeSelectOption>Atlantic · wild caught · raw</NativeSelectOption>
                            <NativeSelectOption>Pacific · cooked</NativeSelectOption>
                        </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="d-serving">Serving (Radix select)</Label>
                        <Select defaultValue="85">
                            <SelectTrigger id="d-serving" className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="85">3 oz (85 g)</SelectItem>
                                <SelectItem value="100">100 g</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="d-notes">Notes</Label>
                        <Textarea id="d-notes" placeholder="Paste a recipe" />
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-6">
                    <div className="flex items-center gap-2.5"><Checkbox id="d-c" defaultChecked /><Label htmlFor="d-c">Keep this food</Label></div>
                    <div className="flex items-center gap-2.5"><Switch id="d-s" defaultChecked /><Label htmlFor="d-s">Show contaminants</Label></div>
                    <RadioGroup defaultValue="g" className="flex gap-5" aria-label="Units">
                        <div className="flex items-center gap-2.5"><RadioGroupItem value="g" id="d-g" /><Label htmlFor="d-g">Grams</Label></div>
                        <div className="flex items-center gap-2.5"><RadioGroupItem value="oz" id="d-oz" /><Label htmlFor="d-oz">Ounces</Label></div>
                    </RadioGroup>
                </div>
                <ToggleGroup type="single" defaultValue="day" aria-label="Plan length">
                    <ToggleGroupItem value="day">A day</ToggleGroupItem>
                    <ToggleGroupItem value="week">A week</ToggleGroupItem>
                </ToggleGroup>
            </Section>

            <Section title="Cards and meters">
                <Card>
                    <CardHeader>
                        <CardTitle>Per 3 oz serving</CardTitle>
                        <CardDescription>% Daily Value for adults.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3.5">
                        {ROWS.map(r => <MeterRow key={r.name} name={r.name} amount={r.amount} percent={`${r.dv}%`} value={r.dv} />)}
                    </CardContent>
                    <CardFooter className="text-[13px] text-subtle-foreground">† From USDA&apos;s older entry for this food.</CardFooter>
                </Card>
                <Card variant="soft" className="gap-2 p-6">
                    <h3 className="text-xl">Where this data comes from</h3>
                    <p className="text-sm">USDA FoodData Central, Foundation Foods, FDC ID <a href="https://fdc.nal.usda.gov/">2684444</a>.</p>
                </Card>
                <Progress value={62} aria-label="Goals met" />
                <div className="grid gap-3 sm:grid-cols-2">
                    {(['default', 'met', 'low', 'high', 'uncertain', 'neutral'] as const).map((tone, i) => (
                        <div key={tone} className="flex flex-col gap-1.5 text-sm">
                            <span className="font-semibold">{tone}{i === 4 && ' (with a min marker, role=meter)'}</span>
                            <Meter value={40 + i * 10} tone={tone} marker={i === 4 ? 60 : undefined} label={i === 4 ? 'Vitamin A: 700 mcg, goal 900 to 3000 mcg' : undefined} now={i === 4 ? 700 : undefined} max={i === 4 ? 3000 : undefined} />
                        </div>
                    ))}
                </div>
                <p className="flex items-center gap-2 text-sm"><Spinner /> Planning… <Spinner className="size-6 text-primary" label="Loading" /></p>
            </Section>

            <Section title="Data table">
                <Table>
                    <TableHeader>
                        <TableRow><TableHead>Nutrient</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">% DV</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                        {ROWS.map(r => (
                            <TableRow key={r.name}>
                                <TableCell className="font-semibold">{r.name}</TableCell>
                                <TableCell className="text-right tabular-nums">{r.amount}</TableCell>
                                <TableCell className="text-right text-muted-foreground tabular-nums">{r.dv}%</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </Section>

            <Section title="Alerts">
                <Alert><AlertTitle>A note</AlertTitle><AlertDescription>Values are per 100 g of edible portion.</AlertDescription></Alert>
                <Alert variant="info"><AlertTitle>Tip</AlertTitle><AlertDescription>Pick at least five foods for a better plan.</AlertDescription></Alert>
                <Alert variant="warning"><AlertTitle>Some goals can&apos;t be met</AlertTitle><AlertDescription>Add a food rich in vitamin D.</AlertDescription></Alert>
                <Alert variant="destructive"><AlertTitle>Couldn&apos;t save</AlertTitle><AlertDescription>Check your connection and try again.</AlertDescription></Alert>
            </Section>

            <Section title="Tabs and accordion">
                <Tabs defaultValue="serving">
                    <TabsList><TabsTrigger value="serving">Per serving</TabsTrigger><TabsTrigger value="100g">Per 100 g</TabsTrigger></TabsList>
                    <TabsContent value="serving">Amounts for 3 oz (85 g).</TabsContent>
                    <TabsContent value="100g">Amounts for 100 g.</TabsContent>
                </Tabs>
                <Accordion type="single" collapsible>
                    <AccordionItem value="a"><AccordionTrigger>How we work this out</AccordionTrigger><AccordionContent>From USDA FoodData Central.</AccordionContent></AccordionItem>
                    <AccordionItem value="b"><AccordionTrigger>Details and sources</AccordionTrigger><AccordionContent>FDA Total Diet Study.</AccordionContent></AccordionItem>
                </Accordion>
            </Section>

            <Section title="Overlays">
                <div className="flex flex-wrap gap-3">
                    <Dialog>
                        <DialogTrigger asChild><Button variant="outline">Open a dialog</Button></DialogTrigger>
                        <DialogContent>
                            <DialogHeader><DialogTitle>Remove this food?</DialogTitle><DialogDescription>It comes off today&apos;s plan.</DialogDescription></DialogHeader>
                            <DialogFooter><Button variant="destructive">Remove</Button></DialogFooter>
                        </DialogContent>
                    </Dialog>
                    <Sheet>
                        <SheetTrigger asChild><Button variant="outline">Open a sheet</Button></SheetTrigger>
                        <SheetContent><SheetHeader><SheetTitle>Your foods</SheetTitle><SheetDescription>Five chosen.</SheetDescription></SheetHeader></SheetContent>
                    </Sheet>
                    <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild><Button variant="outline">A menu</Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                            <DropdownMenuLabel>you@example.com</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem>Account</DropdownMenuItem>
                            <DropdownMenuItem>History</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                    <Tooltip>
                        <TooltipTrigger asChild><Button variant="ghost">Hover for a tooltip</Button></TooltipTrigger>
                        <TooltipContent>From USDA&apos;s older entry</TooltipContent>
                    </Tooltip>
                </div>
            </Section>

            <Section title="Empty state, upgrade card, skeleton">
                <Card className="py-0"><EmptyState icon={<SearchIcon />} title="No foods match “quinoaa”" description="Check the spelling, or try a shorter name." action={<Button variant="outline">Clear the search</Button>} headingLevel={3} /></Card>
                <UpgradeCard title="Plan a whole week" description="Seven days of meals that meet your goals, with a grocery list."
                    features={['Seven days, not one', 'A grocery list you can print', 'Contaminant checks for the whole plan']}
                    action={<><Button>Start a free trial</Button><Button variant="ghost">Not now</Button></>} note="Cancel any time." />
                <Card className="p-6">
                    <UpgradeCard variant="compact" icon={<Icon name="sparkle" size={18} />} title="Photo reading is part of Plus"
                        description="With Plus we read recipe photos with AI." action={<Button>See what Plus adds</Button>} note="You can still paste the recipe as text, free." />
                </Card>
                <div className="flex flex-col gap-2.5"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-5 w-1/2" /><Skeleton className="h-24 w-full rounded-xl" /></div>
                <Separator />
            </Section>
        </PageContainer>
    );
}
