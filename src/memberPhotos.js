const MAX_PHOTO_BYTES = 300 * 1024;

function blobToDataUrl(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result||""));
    reader.onerror=()=>reject(new Error("Could not read the selected photo."));
    reader.readAsDataURL(blob);
  });
}

// Keep profile thumbnails small enough to store safely inside a Firestore person document.
export async function compressMemberPhoto(file) {
  if (!file || !file.type?.startsWith("image/")) throw new Error("Choose an image file such as JPG, PNG, or WebP.");
  if (file.size > 15 * 1024 * 1024) throw new Error("Choose an image smaller than 15 MB.");
  const bitmap=await createImageBitmap(file);
  try {
    const maxDimension=Math.max(bitmap.width,bitmap.height);
    for (const side of [640,512,420,340,280]) {
      const scale=Math.min(1,side/maxDimension);
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext("2d");
      if(!context)throw new Error("This browser cannot process the selected photo.");
      context.fillStyle="#ffffff";context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.78));
      if(blob&&blob.size<=MAX_PHOTO_BYTES)return await blobToDataUrl(blob);
    }
  } finally { bitmap.close?.(); }
  throw new Error("This image could not be compressed enough. Please choose a smaller photo.");
}
