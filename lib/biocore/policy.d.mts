export const BIOCORE_ENABLED: false;
export const BIOCORE_INFERENCE_ENABLED: false;
export function getBioCoreStatus(): Readonly<{enabled:false;enrollmentEnabled:false;verificationEnabled:false;inferenceEnabled:false;release:"disabled"}>;
export function getBioCoreUnavailablePayload(): Readonly<{error:"BIOCORE_UNAVAILABLE";message:string}>;
