
import { axiosWithCreds } from './axiosInstance.js'

export const uploadInitiate = async(fileData)=>{

   const { data } = await axiosWithCreds.post('file/upload/initiate', fileData)
   return data

}  

export async function uploadComplete(fileId){
   const {data} = await axiosWithCreds.post("/file/upload/complete", {fileId})
   return data;

}