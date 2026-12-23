import vineSide from '@/public/decor/vine-side.svg';
import { HOME_MOLECULES, molecule, type MoleculeId } from './molecules';
import styles from './decor.module.css';

const vineSrc = typeof vineSide === 'string' ? vineSide : (vineSide as { src: string }).src;

export interface PageDecorProps {
    /** Which edge the side vine runs down; the molecules go down the other one. Default 'left' (home); food pages use 'right'. */
    vine?: 'left' | 'right';
    /** The molecules, top to bottom (components/decor/molecules.ts). Default: the home page's four. */
    molecules?: readonly MoleculeId[];
    /**
     * The page's content column: 'reading' (760px, the default), 'default' (1120px) or
     * 'wide' (1280px, the planners). The decor only shows when the margin beside it is wide
     * enough: from 1100px, 1480px and 1840px wide respectively.
     */
    content?: 'reading' | 'default' | 'wide';
    /** Where the side decor starts, in px below the top of the content area (just under the header). Default 184. */
    top?: number;
}

/**
 * The side decor for one page: a vine down one edge and a column of molecule drawings
 * down the other (VINE_THEME.md). Decorative only: hidden from assistive technology,
 * never in the way of a click, hidden on narrow screens, and printed never.
 *
 * It fills the page's content area (#main, everything between the header and the footer)
 * and stops there: the vine fades out above the footer, and a molecule that wouldn't fit
 * whole is left out, so short pages just show fewer.
 *
 * Put it once in a page, as a direct child of the page's root element, and keep that root
 * (and anything between it and #main) unpositioned: the decor is placed against #main,
 * not the element it's in.
 *
 *     <PageContainer>
 *         <PageDecor vine="right" molecules={FOOD_MOLECULES} />
 *         ...
 */
export default function PageDecor({ vine = 'left', molecules = HOME_MOLECULES, content = 'reading', top = 184 }: PageDecorProps) {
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
                        <div key={id} className={styles.figure}>
                            <figure className={styles.art}>
                                {/* eslint-disable-next-line @next/next/no-img-element -- decor: a fixed SVG, nothing for next/image to do */}
                                <img src={m.src} alt="" width={m.width} style={{ width: m.width }} loading="lazy" decoding="async" />
                                <figcaption className={styles.caption}>{m.name} · {m.chemical}</figcaption>
                            </figure>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
