# ZYNTH Android signing

This folder contains the public Android signing certificate only.

The private PKCS#12 keystore (`.p12`) and its password are intentionally not stored in the Git repository. They must be kept in protected secret storage and supplied to the release workflow as separate protected values. Do not commit the keystore, its password, or an encoded copy of either.

Certificate file: `1.1-certificate.pem`
