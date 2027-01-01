import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { shrinkPhoto } from '@/features/book/bookPhotos';
import { blobToBase64 } from '@/storage/saveFile';
import { cn } from '@/lib/utils';
import { request } from './api';

/** As fotos não têm endereço público: cada uma é pedida ao serviço com a chave de quem está vendo. */
export function SecretPhoto({
  id,
  alt,
  className,
}: {
  id: string;
  alt: string;
  className?: string;
}) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    request<{ photo: string }>('GET', `/fotos/${id}`).then(
      (res) => active && setPhoto(res.photo),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [id]);
  if (failed)
    return <div className={cn('bg-surface-muted', className)} role="img" aria-label={alt} />;
  if (!photo) return <Skeleton className={className} />;
  return <img src={photo} alt={alt} className={className} />;
}

/** Reduz a foto antes do envio; redesenhar também apaga o local gravado pela câmera. */
export async function preparePhoto(file: Blob): Promise<string> {
  const { blob } = await shrinkPhoto(file, 1400);
  return `data:image/jpeg;base64,${await blobToBase64(blob)}`;
}
