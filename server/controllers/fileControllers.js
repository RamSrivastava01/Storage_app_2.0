import { ObjectId } from "mongodb";
import { createWriteStream } from "fs";
import { rm } from "fs/promises";
import path from "path";

import Directory from "../models/directoryModel.js";
import File from "../models/fileModel.js";
import User from "../models/userModel.js";
import { createGetSignedUrl, createUploadSignedUrl, deleteS3File, getS3FileMetadata } from "../config/S3.js";
import { hkdf } from "crypto";


export async function updateDirectorySize(parentDirId, deltaSize){
   let parentId = parentDirId;

         //Increase the size of each parent folder
      while(parentId){
         const directory = await Directory.findById(parentId)
         directory.size += deltaSize
         await directory.save();
         parentId = directory.parentDirId;
      }
}

export const uploadFile = async (req, res) => {
   const parentDirId = req.params.parentDirId || req.user.rootDirId;
   const parentDirData = await Directory.findOne({
      _id: parentDirId,
   });

   if (!parentDirData) {
      return res
         .status(401)
         .json({ message: "No parent folder found in the database" });
   }
   
   const filename = req.headers.filename || "untitled";
   const fileSize = +req.headers.filesize 
  
   const user = await User.findById(req.user._id)
   const rootDir = await Directory.findById(req.user.rootDirId)
  
   const remainingSpace = user.maxStorageInBytes - rootDir.size 
  
   

   
   if(fileSize >remainingSpace){
      console.log("File is too large")
      return res.destroy();
   }
  
   if (fileSize > 50 * 1024 * 1024){
      res.header("Connection", "Close")
      return res.end()
   }


   const extension = path.extname(filename);

   
   const insertedFile = await File.create({
      extension,
      name: filename,
      size : fileSize,
      parentDirId: parentDirData._id,
      userId: req.user._id,
   });
   

   
   const fileId = insertedFile._id;
   const fullFileName = `${fileId}${extension}`;
   const filePath = `./storage/${fullFileName}`
   const writeStream = createWriteStream(filePath);
   // req.pipe(writeStream); req.pipe does not keep track of the data that has been uploaded


   let totalFileSize = 0;
   let aborted = false;
   let fileUploadComplete = false;
   req.on("data", async(chunk)=>{
      if(aborted)return;
      totalFileSize += chunk.length
      if(totalFileSize > fileSize){
         
         aborted = true
         writeStream.close()
         await rm(filePath)   
         await insertedFile.deleteOne()
         return req.destroy()
      }
      writeStream.write(chunk)
   })
 

   req.on("end", async () => {
      try {
         // parentDirData.size += fileSize
         // await parentDirData.save();
         // let parentId = parentDirData.parentDirId;
         

         //Increase the size of each parent folder
         // while(parentId){
         //    const directory = await Directory.findById(parentId)
         //    directory.size += fileSize
         //    await directory.save();
         //    parentId = directory.parentDirId;
         // }
         fileUploadComplete = true
         await updateDirectorySize(parentDirId, fileSize )
         return res.status(201).json({ message: "File Uploaded", file : insertedFile });
      } catch (error) {
         // if we do next here then the error is caught by the global middleware.
         // Global middleware catches all the request sent by any route. if next() is called
         res.status(404).json({
            message: "Something went wrong while creating the File",
         });
      }
   });

   req.on("close",async ()=>{
      if(!fileUploadComplete){
         try{
            await insertedFile.deleteOne();
            await rm(filePath)
         }catch(err){
            console.error("Error cleaning up aborted file")
         }
      }
   })

   req.on("error", async () => {
      await File.deleteOne({ _id: insertedFile._id });
      return res.status(404).json({
         message: "File upload failed",
      });
   });
};

export const getFile = async (req, res) => {
   const { id } = req.params;

   const fileData = await File.findOne({
      _id: new ObjectId(id),
      userId: req.user._id,
   }).lean();

   if (!fileData) {
      return res.status(404).json({ message: `${id} does not exist` });
   }

   const filePath = `${process.cwd()}/storage/${id}${fileData.extension}`;
   
   

   if (req.query.action === "download") {
      // res.set("Content-Disposition", `attachment; filename=${fileData.name}`);
      const fileUrl = await createGetSignedUrl(
         {
            key : `${id}${fileData.extension}`, download : true, filename : fileData.name
         });   
         return res.redirect(fileUrl)
      // return res.download(filePath, fileData.name);
   }
   //AWS code
    const fileUrl = await createGetSignedUrl({key : `${id}${fileData.extension}`,  filename : fileData.name });
   return res.redirect(fileUrl)
      


   // Normal code
   // res.sendFile(filePath, (err) => {
   //    // console.log(err);
   //    if (!res.headersSent && err) {
   //       return res.status(404).json({ error: "File not found!" });
   //    }
   // });
};

export const renameFile = async (req, res) => {
   const { id } = req.params;

   const fileData = await File.findOne({
      _id: new ObjectId(id),
      userId: req.user._id,
   });
   if (!fileData) {
      return res.status(404).json({ message: "File not available to Edit" });
   }

   try {
      fileData.name = req.body.newFilename;
      await fileData.save();
      return res.status(200).json({
         message: "File rename successful",
      });
   } catch (error) {
      console.log({ error });
      return res.status(404).json({
         message: "Something went wrong while Renaming",
      });
   }
};

export const deleteFile = async (req, res) => {
   const { id } = req.params;

   const fileData = await File.findOne({
      _id: id,
      userId: req.user._id,
   });

   if (!fileData) {
      return res.status(404).json({ message: "File not available to delete" });
   }
   try {
      await fileData.deleteOne();
      await updateDirectorySize(fileData.parentDirId, -fileData.size )
      
      //Now delete s3 Object not from the storage folder in the local machine

      await deleteS3File({key : `${fileData.id}${fileData.extension}`})
      

      //await rm(`./storage/${id}${fileData.extension}`);
       let parentId = fileData.parentDirId;
     

      return res.json({ message: "File Deleted Successfully" });
   } catch (err) {
      console.error(err);

      return res.status(404).json({
         message: "File Not Found",
      });
   }
};

export const uploadInitiate = async (req, res, next)=>{
   
    const parentDirId = req.body.parentDirId || req.user.rootDirId;
   
   
  
  
   try {
      const parentDirData = await Directory.findOne({
      _id: parentDirId,
   });

   if (!parentDirData) {
      return res
         .status(401)
         .json({ message: "No parent folder found in the database" });
   }
    
      const filename = req.body.name || "untitled";
      const fileSize = +req.body.size 
  
      const user = await User.findById(req.user._id)
      const rootDir = await Directory.findById(req.user.rootDirId)
     
      const remainingSpace = user.maxStorageInBytes - rootDir.size 
     
      
      
      if(fileSize >remainingSpace){
         console.log("File is too large")
         return res.status(507).json({error : "Insufficient storage"})
      }
     
      // if (fileSize > 50 * 1024 * 1024){
      //    res.header("Connection", "Close")
      //    return res.end()
      // }
   
   
      const extension = path.extname(filename);
   
      
      const insertedFile = await File.create({
         extension,
         name: filename,
         size : fileSize,
         parentDirId: parentDirData._id,
         userId: req.user._id,
         isUploading : true
      });
      
   
      const uploadSignedUrl = await createUploadSignedUrl({key : `${insertedFile.id}${extension}`, contentType : req.body.contentType})
      
      return res.json({uploadSignedUrl, fileId : insertedFile.id})
   } catch (error) {
      console.error(error)
      next(error)
   }
}

export async function uploadComplete(req,res, next){
   const {fileId} = req.body

   const file = await File.findById(fileId)
   if(!file){
      return res.status(404).json({error : "File not found in the Records"})
   }

   try {
      const fileMetadata = await getS3FileMetadata({key : `${file.id}${file.extension}`})
      if(fileMetadata.ContentLength !== file.size){
         await file.deleteOne();
         return res.status(400).json({error : "The file that you uploaded, does not match"})
      }
    file.isUploading = false;
    await file.save();
   await updateDirectorySize(file.parentDirId, file.size)
   return res.status(200).json({message : "File uploaded successfully"})
   } catch (error) {
      console.log(error)
      return res
               .status(404)
               .json({error : "File could not be uploaded properly"})
   }
   console.log(fileMetadata)

   return res.json({message : "Hit upload complete url"})
}