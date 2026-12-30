import { WrbPlayerPage, wrbPlayerMetadata, wrbPlayerParams } from '@/components/wrb/WrbPlayerPage';

type Props = { params: Promise<{ fideId: string }> };

export const generateStaticParams = () => wrbPlayerParams('rapid-women');
export const generateMetadata = ({ params }: Props) => wrbPlayerMetadata('rapid-women', params);

export default function Page({ params }: Props) {
  return <WrbPlayerPage event="rapid-women" params={params} />;
}
