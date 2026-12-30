import { WrbPlayerPage, wrbPlayerMetadata, wrbPlayerParams } from '@/components/wrb/WrbPlayerPage';

type Props = { params: Promise<{ fideId: string }> };

export const generateStaticParams = () => wrbPlayerParams('rapid-open');
export const generateMetadata = ({ params }: Props) => wrbPlayerMetadata('rapid-open', params);

export default function Page({ params }: Props) {
  return <WrbPlayerPage event="rapid-open" params={params} />;
}
