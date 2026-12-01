export const limits = Object.freeze({
  stops: 12, minimumStops: 2, additionalImages: 6, stopImages: 3, voyageStopImages: 5,
  imageBytes: 2 * 1024 * 1024, sourceImageBytes: 20 * 1024 * 1024, imageEdge: 1600,
});
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const imageUrl = path => '/api/daylog/images/' + path;

export const voyagePhotoUrl = (id, file, publicImage = false) => '/api/daylog/' + (publicImage ? 'journals/' : 'voyages/') + id + '/photos/' + file + '.webp';
