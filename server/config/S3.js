import {DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client} from '@aws-sdk/client-s3'
import {getSignedUrl} from '@aws-sdk/s3-request-presigner'

export const s3Client = new S3Client({
   region : 'ap-south-1',
   profile: "default"
});



export async function createUploadSignedUrl({key, contentType}){
      const command = new PutObjectCommand({
      Bucket: "zencloud-storage-app",
      Key: key,
      ContentType : contentType
      
   })
   const url = await getSignedUrl(s3Client, command, {
      expiresIn: 360, 
      signableHeaders : new Set(['Content-Type '])
   })

   return url
}

export async function createGetSignedUrl({key, download = false, filename}){
     const command = new GetObjectCommand({
      Bucket: "zencloud-storage-app",
      Key: key,
      ResponseContentDisposition : `${download ? 'attachment' : "inline"}; filename=${encodeURIComponent(filename)}`
   })
   const url = await getSignedUrl(s3Client, command, {
      expiresIn: 360, 
      
   })

   return url
}

export async function getS3FileMetadata({key}){
   const command = new HeadObjectCommand({
      Bucket : `zencloud-storage-app`,
      Key : key
   })

   const response = await s3Client.send(command)
   return response
}

export async function deleteS3File({key}){
     const command = new DeleteObjectCommand({
      Bucket: "zencloud-storage-app",
      Key: key,
      
   })
  return await s3Client.send(command)
}

export async function deleteS3Files(keys){
   const command = new DeleteObjectsCommand({
      Bucket : "zencloud-storage-app",
      Delete : {
         Objects : keys,
         Quiet : false
      }
   })
   return await s3Client.send(command)
}