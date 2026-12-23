import { PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';

/**
 * The <main> of an /account page, in the reading column with the side decor. The header,
 * footer and skip link come from app/layout.tsx. `narrow` keeps a single card (sign-in,
 * the email link's confirm step) to a comfortable form width, centred.
 */
export default function AccountFrame({ children, narrow = false }: { children: React.ReactNode; narrow?: boolean }) {
    return (
        <PageContainer className="flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <PageDecor />
            {narrow ? <div className="mx-auto flex w-full max-w-[32rem] flex-col gap-6">{children}</div> : children}
        </PageContainer>
    );
}
