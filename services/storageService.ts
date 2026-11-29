import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebaseConfig';

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;

/**
 * Resize and compress an image File client-side before uploading to Firebase Storage.
 * Keeps uploads fast on mobile networks and well under Storage size limits.
 */
export async function compressImageFile(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        if (width >= height) {
          height = Math.round((height * MAX_DIMENSION) / width);
          width = MAX_DIMENSION;
        } else {
          width = Math.round((width * MAX_DIMENSION) / height);
          height = MAX_DIMENSION;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not initialize image compression canvas.'));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to compress image.'));
            return;
          }
          resolve(blob);
        },
        'image/jpeg',
        JPEG_QUALITY
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load selected image.'));
    };

    img.src = objectUrl;
  });
}

/**
 * Upload a compressed journal photo to Firebase Storage and return its download URL.
 */
export async function uploadJournalPhoto(
  uid: string,
  journalId: string,
  entryId: string,
  file: File
): Promise<string> {
  const compressed = await compressImageFile(file);
  const storageRef = ref(storage, `users/${uid}/journals/${journalId}/${entryId}.jpg`);
  await uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' });
  return getDownloadURL(storageRef);
}
