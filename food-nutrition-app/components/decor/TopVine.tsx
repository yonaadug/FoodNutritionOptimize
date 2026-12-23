import vineTop from '@/public/decor/vine-top.svg';
import styles from './decor.module.css';

const src = typeof vineTop === 'string' ? vineTop : (vineTop as { src: string }).src;

/**
 * The vine across the top of every page, behind the header. Rendered once, by
 * app/layout.tsx; pages don't add it. A page whose <PageDecor> puts its side vine on the
 * right gets this one running from the right as well.
 *
 * The art is drawn at a fixed scale, never stretched to the screen: wide screens get more
 * of it, side by side (every other copy mirrored, so the stem joins up), and its leaves
 * fade out above the first line of the page, however wide the screen.
 */
export default function TopVine() {
    return (
        <div className={styles.top} aria-hidden="true">
            <div className={styles.topStrip}>
                {[0, 1, 2, 3].map(i => (
                    // eslint-disable-next-line @next/next/no-img-element -- decor: a fixed SVG, nothing for next/image to do
                    <img key={i} src={src} alt="" width={1200} height={260} decoding="async" fetchPriority="low" data-mirror={i % 2 === 1 || undefined} />
                ))}
            </div>
        </div>
    );
}
