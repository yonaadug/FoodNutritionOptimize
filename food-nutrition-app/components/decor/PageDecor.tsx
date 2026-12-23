import vineSide from '@/public/decor/vine-side.svg';
import { HOME_MOLECULES, molecule, type MoleculeId } from './molecules';
import styles from './decor.module.css';

const vineSrc = typeof vineSide === 'string' ? vineSide : (vineSide as { src: string }).src;

export interface PageDecorProps {
    /** Which edge the side vine runs down; the molecules go down the other one. Default 'left' (home); food pages use 'right'. */
    vine?: 'left' | 'right';
    /** The molecules, top to bottom (components/decor/molecules.ts). Default: the home page's four. */
    molecules?: readonly MoleculeId[];
    /** The page's content column: 'reading' (760px, the default) or 'default' (1120px). The decor only shows when the margin beside it is wide enough. */
    content?: 'reading' | 'default';
    /** Where the side decor starts, in px from the top of the page. Default 260. */
    top?: number;
}

/**
 * The side decor for one page: a vine down one edge and a column of molecule drawings
 * down the other (VINE_THEME.md). Decorative only: hidden from assistive technology,
 * never in the way of a click, hidden on narrow screens, and printed never.
 *
 * Put it once in a page, as a direct child of the page's root element, and keep that root
 * (and anything between it and <body>) unpositioned: the decor is placed against the whole
 * page, not the element it's in.
 *
 *     <main className="page-reading">
 *         <PageDecor vine="right" molecules={FOOD_MOLECULES} />
 *         ...
 */
export default function PageDecor({ vine = 'left', molecules = HOME_MOLECULES, content = 'reading', top = 260 }: PageDecorProps) {
    return (
        <div className={styles.side} data-vine={vine} data-decor-vine={vine} data-content={content} aria-hidden="true">
            <div className={styles.vine} style={{ top }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- decor: a fixed SVG, nothing for next/image to do */}
                <img src={vineSrc} alt="" width={200} height={1100} loading="lazy" decoding="async" />
            </div>
            <div className={styles.molecules} style={{ top: top + 40 }}>
                {molecules.map(id => {
                    const m = molecule(id);
                    return (
                        <figure key={id} className={styles.figure}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- decor: a fixed SVG, nothing for next/image to do */}
                            <img src={m.src} alt="" width={m.width} style={{ width: m.width }} loading="lazy" decoding="async" />
                            <figcaption className={styles.caption}>{m.name} · {m.chemical}</figcaption>
                        </figure>
                    );
                })}
            </div>
        </div>
    );
}
