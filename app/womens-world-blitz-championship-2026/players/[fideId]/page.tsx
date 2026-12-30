import { WrbPlayerPage, wrbPlayerMetadata, wrbPlayerParams } from '@/components/wrb/WrbPlayerPage';

type Props = { params: Promise<{ fideId: string }> };

export const generateStaticParams = () => wrbPlayerParams('blitz-women');
export const generateMetadata = ({ params }: Props) => wrbPlayerMetadata('blitz-women', params);

export default function Page({ params }: Props) {
  return <WrbPlayerPage event="blitz-women" params={params} />;
}
