/**
 * Server-side image decoding and five-point similarity alignment.
 * Raw camera media is processed in memory only; callers must not persist it.
 */
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 2560;
const MAX_IMAGE_PIXELS = 4_000_000;
const CANONICAL_112 = [[38.2946,51.6963],[73.5318,51.5014],[56.0252,71.7366],[41.5493,92.3655],[70.7299,92.2041]];

export class BioCoreImageError extends Error {
  constructor(code, message) { super(message); this.name = "BioCoreImageError"; this.code = code; }
}

export async function decodeBioCoreImage(input, { sharpFactory } = {}) {
  if (!(input instanceof Uint8Array) || input.byteLength === 0 || input.byteLength > MAX_IMAGE_BYTES) {
    throw new BioCoreImageError("IMAGE_SIZE_INVALID", "Image must be a non-empty byte array within the capture limit.");
  }
  let sharp = sharpFactory;
  if (!sharp) {
    try { const module = await import("sharp"); sharp = module.default; }
    catch { throw new BioCoreImageError("IMAGE_DECODER_UNAVAILABLE", "The private image decoder is unavailable."); }
  }
  try {
    const pipeline = sharp(Buffer.from(input), { failOn: "error", limitInputPixels: MAX_IMAGE_PIXELS, animated: true });
    const metadata = await pipeline.metadata();
    if (!["jpeg","png","webp"].includes(metadata.format)) throw new BioCoreImageError("IMAGE_FORMAT_REJECTED", "Only JPEG, PNG and WebP captures are accepted.");
    if ((metadata.pages ?? 1) !== 1) throw new BioCoreImageError("ANIMATED_IMAGE_REJECTED", "Animated or multi-page images are not accepted.");
    if (!Number.isInteger(metadata.width) || !Number.isInteger(metadata.height) || metadata.width < 160 || metadata.height < 160
      || metadata.width > MAX_IMAGE_DIMENSION || metadata.height > MAX_IMAGE_DIMENSION
      || metadata.width * metadata.height > MAX_IMAGE_PIXELS) {
      throw new BioCoreImageError("IMAGE_DIMENSIONS_INVALID", "Image dimensions are outside supported capture bounds.");
    }
    const { data, info } = await pipeline.rotate().removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 3 || info.width * info.height > MAX_IMAGE_PIXELS) throw new BioCoreImageError("IMAGE_DECODE_INVALID", "Decoded image is not a bounded RGB frame.");
    return Object.freeze({ width: info.width, height: info.height, channels: 3, pixels: new Uint8Array(data) });
  } catch (error) {
    if (error instanceof BioCoreImageError) throw error;
    throw new BioCoreImageError("IMAGE_DECODE_FAILED", "Image could not be decoded safely.");
  }
}

function validateLandmarks(landmarks, width, height) {
  if (!Array.isArray(landmarks) || landmarks.length !== 5) throw new BioCoreImageError("LANDMARKS_INVALID", "Exactly five facial landmarks are required.");
  const points = landmarks.map(point => {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) {
      throw new BioCoreImageError("LANDMARKS_INVALID", "Facial landmarks are outside the decoded image.");
    }
    return [point.x, point.y];
  });
  const eyeDistance = Math.hypot(points[0][0]-points[1][0], points[0][1]-points[1][1]);
  if (eyeDistance < 12 || eyeDistance > Math.min(width,height)*0.8) throw new BioCoreImageError("LANDMARK_GEOMETRY_INVALID", "Facial landmark geometry is unsuitable.");
  return points;
}

function fitSimilarity(source, target) {
  const sm=[0,0], tm=[0,0];
  for(let i=0;i<5;i++){sm[0]+=source[i][0]/5;sm[1]+=source[i][1]/5;tm[0]+=target[i][0]/5;tm[1]+=target[i][1]/5;}
  let denominator=0,real=0,imaginary=0;
  for(let i=0;i<5;i++){
    const sx=source[i][0]-sm[0],sy=source[i][1]-sm[1],tx=target[i][0]-tm[0],ty=target[i][1]-tm[1];
    denominator+=sx*sx+sy*sy;real+=sx*tx+sy*ty;imaginary+=sx*ty-sy*tx;
  }
  if(denominator<1e-6)throw new BioCoreImageError("LANDMARK_GEOMETRY_INVALID","Landmarks are degenerate.");
  const a=real/denominator,b=imaginary/denominator,tx=tm[0]-(a*sm[0]-b*sm[1]),ty=tm[1]-(b*sm[0]+a*sm[1]),determinant=a*a+b*b;
  if(!Number.isFinite(determinant)||determinant<1e-5)throw new BioCoreImageError("ALIGNMENT_INVALID","Face alignment transform is invalid.");
  return {a,b,tx,ty,determinant};
}

export function alignBioCoreFace112(decoded, landmarks) {
  if(!decoded||!(decoded.pixels instanceof Uint8Array)||decoded.channels!==3||!Number.isInteger(decoded.width)||!Number.isInteger(decoded.height)||decoded.pixels.length!==decoded.width*decoded.height*3){
    throw new BioCoreImageError("DECODED_FRAME_INVALID","A valid decoded RGB frame is required.");
  }
  const {a,b,tx,ty,determinant}=fitSimilarity(validateLandmarks(landmarks,decoded.width,decoded.height),CANONICAL_112);
  const output=new Uint8Array(112*112*3);
  for(let y=0;y<112;y++)for(let x=0;x<112;x++){
    const dx=x-tx,dy=y-ty,sx=(a*dx+b*dy)/determinant,sy=(-b*dx+a*dy)/determinant,out=(y*112+x)*3;
    if(sx<0||sy<0||sx>=decoded.width-1||sy>=decoded.height-1)continue;
    const x0=Math.floor(sx),y0=Math.floor(sy),fx=sx-x0,fy=sy-y0;
    for(let c=0;c<3;c++){
      const p00=decoded.pixels[(y0*decoded.width+x0)*3+c],p10=decoded.pixels[(y0*decoded.width+x0+1)*3+c];
      const p01=decoded.pixels[((y0+1)*decoded.width+x0)*3+c],p11=decoded.pixels[((y0+1)*decoded.width+x0+1)*3+c];
      output[out+c]=Math.round((p00+(p10-p00)*fx)+((p01+(p11-p01)*fx)-(p00+(p10-p00)*fx))*fy);
    }
  }
  return Object.freeze({width:112,height:112,channels:3,pixels:output,transform:Object.freeze({a,b,tx,ty,determinant})});
}


/**
 * Complete decode -> detect -> align processing boundary. The detector must
 * be a vetted local adapter; client-provided detections are never accepted.
 */
export async function processBioCoreImageFrame(input,{detector,sharpFactory}={}){
  if(typeof detector!=="function")throw new BioCoreImageError("DETECTOR_UNAVAILABLE","A vetted server-side face detector is required.");
  const decoded=await decodeBioCoreImage(input,{sharpFactory});
  const detections=await detector({pixels:decoded.pixels,width:decoded.width,height:decoded.height,channels:3});
  if(!Array.isArray(detections)||detections.length!==1)throw new BioCoreImageError("FACE_COUNT_INVALID","Exactly one face must be detected.");
  const face=detections[0];
  if(!Number.isFinite(face?.confidence)||face.confidence<0||face.confidence>1)throw new BioCoreImageError("DETECTION_INVALID","Face detector confidence is invalid.");
  const aligned=alignBioCoreFace112(decoded,face.landmarks);
  return Object.freeze({alignedFace:aligned,detectorConfidence:face.confidence});
}
