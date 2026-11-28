import { ObjectId } from "mongodb";
import { createWriteStream } from "fs";
import { rm } from "fs/promises";
import path from "path";

import Directory from "../models/directoryModel.js";
import File from "../models/fileModel.js";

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
   
   if (fileSize > 50 * 1024 * 1024){
      res.header("Connection", "Close")
      return res.end()
   }


   const extension = path.extname(filename);

   console.log("file insertion started");
   const insertedFile = await File.create({
      extension,
      name: filename,
      size : fileSize,
      parentDirId: parentDirData._id,
      userId: req.user._id,
   });
   console.log({insertedFile});

   console.log("file insertion complete");
   const fileId = insertedFile._id;
   const fullFileName = `${fileId}${extension}`;
   const filePath = `./storage/${fullFileName}`
   const writeStream = createWriteStream(filePath);
   // req.pipe(writeStream); req.pipe does not keep track of the data that has been uploaded


   let totalFileSize = 0;
   let aborted = false;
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
      return res.download(filePath, fileData.name);
   }
   res.sendFile(filePath, (err) => {
      // console.log(err);
      if (!res.headersSent && err) {
         return res.status(404).json({ error: "File not found!" });
      }
   });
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
      await rm(`./storage/${id}${fileData.extension}`);
      await fileData.deleteOne();
       let parentId = fileData.parentDirId;

         //Decrease the size of each parent folder
         // while(parentId){
         //    const directory = await Directory.findById(parentId)
         //    directory.size += -fileData.size;
         //    await directory.save();
         //    parentId = directory.parentDirId;
         // }
         await updateDirectorySize(parentId, -fileData.size )

      return res.json({ message: "File Deleted Successfully" });
   } catch (err) {
      console.error(err);

      return res.status(404).json({
         message: "File Not Found",
      });
   }
};
