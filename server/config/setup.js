import mongoose from "mongoose";
import { connectDb } from "./db.js";

await connectDb();
const client = mongoose.connection.getClient();

try {
   const db = mongoose.connection.db;
   await db.command({
      collMod: "users",
      validator: {
         $jsonSchema: {
            required: ["_id", "name", "email", "rootDirId"],
            properties: {
               _id: {
                  bsonType: "objectId",
               },
               name: {
                  bsonType: "string",
                  minLength: 2,
               },
               maxStorageInBytes : {
                  bsonType : "int"
               },
               password: {
                  bsonType: "string",
                  minLength: 4,
               },
               email: {
                  bsonType: "string",
                  pattern: "^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+.[a-zA-Z]{2,}$",
               },
               rootDirId: {
                  bsonType: "objectId",
               },
               picture: {
                  bsonType: "string",
               },
               role: {
                  bsonType: "string",
                  enum: ["Admin", "Manager", "User"],
               },
               deleted: {
                  bsonType: "bool",
               },
            },
            additionalProperties: false,
         },
      },
      validationAction: "error",
      validationLevel: "strict",
   });

   await db.command({
      collMod: "directories",
      validator: {
         $jsonSchema: {
            required: ["_id", "name", "parentDirId", "userId"],
            properties: {
               _id: {
                  bsonType: "objectId",
               },
               name: {
                  bsonType: "string",
                  minLength: 2,
               },
                size: {
                  bsonType: "number",
               },
               parentDirId: {
                  bsonType: ["objectId", "null"],
               },
               userId: {
                  bsonType: "objectId",
               },
            },
            additionalProperties: true,
         },
      },

      validationAction: "error",
      validationLevel: "strict",
   });

   await db.command({
      collMod: "files",
      validator: {
         $jsonSchema: {
            required: ["_id", "name", "extension", "userId", "parentDirId"],
            properties: {
               name: {
                  bsonType: "string",
                  description: "must be a string and is required",
               },
               size : {
                  bsonType : "int",
                  description : "Size of the file must be defined"
               },
                isUploading : {
                  bsonType : "bool",
                  description : "Here it is a boolean value while uploading"
               },
               _id: {
                  bsonType: "objectId",
                  description: "Id must be type of Object Id",
               },
               extension: {
                  bsonType: "string",
                  description: "must be a string and is required",
                  pattern: "^\\.[a-zA-Z0-9]+$",
               },
               createdAt: {
                  bsonType: "date",
                  description: "File creation timestamp"
        },
          updatedAt: {
          bsonType: "date",
          description: "Last modification timestamp"
        },
               userId: {
                  bsonType: "objectId",
                  description: "must be an ObjectId and is required",
               },
               parentDirId: {
                  bsonType: "objectId",
                  description: "must be an ObjectId and is required",
               },
               
            },
            additionalProperties: false,
         },
      },

      validationAction: "error",
      validationLevel: "strict",
      
   });
} catch (error) {
   console.log("error setting up the Database");
   console.log(error);
} finally {
   client.close();
}
