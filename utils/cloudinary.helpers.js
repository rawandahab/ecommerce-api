import cloudinary from "../config/cloudinary.js";

// Multer + Cloudinary puts the public URL in `path` and the public id in `filename`.
export function filesToImages(files = []) {
  return files.map((file) => ({
    public_id: file.filename,
    url: file.path
  }));
}

// Removes images from Cloudinary. Never throws: it returns the public ids that
// could not be removed so the caller decides what to do.
export async function deleteCloudinaryImages(publicIds = []) {
  const results = await Promise.allSettled(
    publicIds.map((publicId) => cloudinary.uploader.destroy(publicId))
  );

  const failed = [];
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error("Cloudinary delete failed:", publicIds[index], result.reason?.message);
      failed.push(publicIds[index]);
    }
  });

  return failed;
}
