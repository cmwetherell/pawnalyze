import { WrbPlayerPage, wrbPlayerMetadata, wrbPlayerParams } from '@/components/wrb/WrbPlayerPage';

type Props = { params: Promise<{ fideId: string }> };

export const generateStaticParams = () => wrbPlayerParams('blitz-open');
export const generateMetadata = ({ params }: Props) => wrbPlayerMetadata('blitz-open', params);

export default function Page({ params }: Props) {
  return <WrbPlayerPage event="blitz-open" params={params} />;
}
