import vineTop from '@/public/decor/vine-top.svg';
import styles from './decor.module.css';

const src = typeof vineTop === 'string' ? vineTop : (vineTop as { src: string }).src;

/**
 * The vine across the top of every page, behind the header. Rendered once, by
 * app/layout.tsx; pages don't add it. A page whose <PageDecor> puts its side vine on the
 * right gets this one anchored on the right as well.
 */
export default function TopVine() {
    return (
        <div className={styles.top} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element -- decor: a fixed SVG, nothing for next/image to do */}
            <img src={src} alt="" width={1200} height={260} decoding="async" fetchPriority="low" />
        </div>
    );
}
