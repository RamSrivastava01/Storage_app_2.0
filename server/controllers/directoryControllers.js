import { ObjectId } from "mongodb";
import { rm } from "node:fs/promises";
import Directory from "../models/directoryModel.js";
import File from "../models/fileModel.js";
import { updateDirectorySize } from "./fileControllers.js";
import { deleteS3Files } from "../config/S3.js";

export const getDirectorById = async (req, res) => {
   const user = req.user;
   const id = String(req.params.id || user.rootDirId);
   const directoryObjectId = new ObjectId(id);

   const directoryData = await Directory.findOne({
      _id: directoryObjectId,
      userId: user._id,
   }).lean();

   if (!directoryData) {
      return res.status(404).json({
         error: "Directory not found or you do not have access to it!",
      });
   }

   const files = await File.find({ parentDirId: directoryData._id }).lean();
   // Files initiated for direct S3 upload are not present in ./storage.
   // Their size is saved when the File record is created, so do not stat a
   // local path here.
   const filesWithSize = files.map((file) => ({
      ...file,
      id: file._id,
   }));

   const directories = await Directory.find({
      parentDirId: { $in: [id, directoryObjectId] },
      userId: user._id,
   }).lean();
   return res.status(200).json({
      ...directoryData,
      files: filesWithSize,
      directories: directories.map((dir) => ({ ...dir, id: dir._id })),
   });
};

export const createDirectory = async (req, res, next) => {
   const user = req.user;

   const parentDirId = req.params.parentDirId
      ? new ObjectId(req.params.parentDirId)
      : user.rootDirId;
   const dirname = req.headers.dirname || "New Folder";
   try {
      const parentDir = await Directory.findOne({
         _id: parentDirId,
      }).lean();

      if (!parentDir)
         return res
            .status(404)
            .json({ message: "Parent Directory Does not exist!" });

      // console.log(parentDirId);
      await Directory.insertOne({
         name: String(dirname),
         userId: user._id,
         parentDirId,
      });
      return res.status(201).json({ message: "Directory Created!" });
   } catch (err) {
      if (err.code === 121) {
         res.status(400).json({
            error: "Invalid input, please enter valid details",
         });
      } else {
         next(err);
      }
   }
};

export const renameDirectory = async (req, res, next) => {
   const user = req.user;
   const { id } = req.params;
   const { newDirName } = req.body;

   try {
      const a = await Directory.findOneAndUpdate(
         {
            _id: id,
            userId: user._id,
         },
         { $set: { name: newDirName } },
      );
      console.log(a);
      res.status(200).json({ message: "Directory Renamed!" });
   } catch (err) {
      next(err);
   }
};

export const deleteDirectory = async (req, res, next) => {
   const { id } = req.params;

   try {
      const directoryData = await Directory.findOne({
         _id: id,
         userId: req.user._id,
      }).lean();

      if (!directoryData) {
         return res.status(404).json({ error: "Directory not found!" });
      }

      async function getDirectoryContents(id) {
         

         let files = await File.find({ parentDirId: id })
            .select("extension")
            .lean();
         let directories = await Directory.find({ parentDirId: id })
            .select("_id")
            .lean();

         for (const { _id } of directories) {
            const { files: childFiles, directories: childDirectories } =
               await getDirectoryContents(_id);

            files = [...files, ...childFiles];
            directories = [...directories, ...childDirectories];
         }

         return { files, directories };
      }

      const { files, directories } = await getDirectoryContents(id);

      //Deleting files(Objects) from s3
      const keysArray = files.map(({_id, extension})=>({Key: `${_id}${extension}`}))
      console.log({keysArray})
      const deletedFilesResponse = await deleteS3Files(keysArray)
      console.log({deletedFilesResponse})

      //we do need to delete files from db now, delete it from s3
      // for (const { _id, extension } of files) {
      //    await rm(`./storage/${_id.toString()}${extension}`);
      // }

      await File.deleteMany({
         _id: { $in: files.map(({ _id }) => _id) },
      });

      await Directory.deleteMany({
         _id: { $in: [...directories.map(({ _id }) => _id), id] },
      });
      await updateDirectorySize(directoryData.parentDirId, -directoryData.size )
      return res.json({ message: "Files deleted successfully" });
   } catch (err) {
      next(err);
   }
  
};
