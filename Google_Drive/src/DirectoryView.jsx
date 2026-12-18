import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import DirectoryHeader from "./components/DirectoryHeader";
import CreateDirectoryModal from "./components/CreateDirectoryModal";
import FileDetailsModal from "./components/FileDetailsModal";
import RenameModal from "./components/RenameModal";
import DirectoryList from "./components/DirectoryList";
import "./DirectoryView.css";
import { uploadComplete, uploadInitiate } from "./apis/fileApi.js";

function DirectoryView() {
   const BASE_URL = `${window.location.protocol}//${window.location.hostname}:4000`;
   const { dirId } = useParams();
   const navigate = useNavigate();

   // Displayed directory name
   const [directoryName, setDirectoryName] = useState("My Drive");

   // Lists of items
   const [directoriesList, setDirectoriesList] = useState([]);
   const [filesList, setFilesList] = useState([]);

   // Error state
   const [errorMessage, setErrorMessage] = useState("");

   // Modal states
   const [showCreateDirModal, setShowCreateDirModal] = useState(false);
   const [newDirname, setNewDirname] = useState("New Folder");

   const [showRenameModal, setShowRenameModal] = useState(false);
   const [fileDetails, setFileDetails] = useState(null);
   const [renameType, setRenameType] = useState(null); // "directory" or "file"
   const [renameId, setRenameId] = useState(null);
   const [renameValue, setRenameValue] = useState("");

   // Uploading states
   const fileInputRef = useRef(null);
   const [uploadQueue, setUploadQueue] = useState([]); // queued items to upload
   const [uploadXhrMap, setUploadXhrMap] = useState({}); // track XHR per item
   const [progressMap, setProgressMap] = useState({}); // track progress per item
   const [isUploading, setIsUploading] = useState(false); // indicates if an upload is in progress

   // Context menu
   const [activeContextMenu, setActiveContextMenu] = useState(null);
   const [contextMenuPos, setContextMenuPos] = useState({ x: 0, y: 0 });

   /**
    * Utility: handle fetch errors
    */
   async function handleFetchErrors(response) {
      if (!response.ok) {
         let errMsg = `Request failed with status ${response.status}`;
         try {
            const data = await response.json();
            if (data.error) errMsg = data.error;
         } catch {
            // If JSON parsing fails, default errMsg stays
         }
         throw new Error(errMsg);
      }
      return response;
   }

   /**
    * Fetch directory contents
    */
   async function getDirectoryItems(clearError = true) {
      if (clearError) {
         setErrorMessage(""); // clear any existing error
      }
      try {
         const response = await fetch(`${BASE_URL}/directory/${dirId || ""}`, {
            credentials: "include",
         });

         if (response.status === 401) {
            navigate("/login");
            return;
         }

         await handleFetchErrors(response);
         const data = await response.json();
         // console.log(data);

         // Set directory name
         setDirectoryName(dirId ? data.name : "My Drive");

         // Reverse directories and files so new items show on top
         setDirectoriesList([...data.directories].reverse());
         setFilesList((prev) => {
            const uploadingFiles = prev.filter((file) =>
               file.id?.startsWith("temp-"),
            );
            const serverFiles = [...data.files].reverse();

            return [...uploadingFiles, ...serverFiles];
         });
      } catch (error) {
         setErrorMessage(error.message);
      }
   }

   useEffect(() => {
      const refreshTimer = window.setTimeout(() => {
         getDirectoryItems(false);
         // Reset context menu
         setActiveContextMenu(null);
      }, 0);

      return () => window.clearTimeout(refreshTimer);
   }, [dirId]);

   /**
    * Decide file icon
    */
   function getFileIcon(filename) {
      const ext = filename.split(".").pop().toLowerCase();
      switch (ext) {
         case "pdf":
            return "pdf";
         case "png":
         case "jpg":
         case "jpeg":
         case "gif":
            return "image";
         case "mp4":
         case "mov":
         case "avi":
            return "video";
         case "zip":
         case "rar":
         case "tar":
         case "gz":
            return "archive";
         case "js":
         case "jsx":
         case "ts":
         case "tsx":
         case "html":
         case "css":
         case "py":
         case "java":
            return "code";
         default:
            return "alt";
      }
   }

   /**
    * Click row to open directory or file
    */
   function handleRowClick(type, id) {
      if (type === "directory") {
         navigate(`/directory/${id}`);
      } else {
         window.location.href = `${BASE_URL}/file/${id}`;
      }
   }

   /**
    * Select one file for upload
    */
   async function handleFileSelect(e) {
      const file = e.target.files?.[0];
      if (!file) return;

      let newItem;
      try {
         const { uploadSignedUrl, fileId } = await uploadInitiate({
            name: file.name,
            size: file.size,
            contentType: file.type,
            parentDirId: dirId,
         });

         newItem = {
            file,
            name: file.name,
            size: file.size,
            id: `temp-${crypto.randomUUID()}`,
            fileId,
            uploadSignedUrl,
            isUploading: false,
         };
      } catch (error) {
         setErrorMessage(error.response?.data?.error || error.message);
         e.target.value = "";
         return;
      }

      // Put it at the top of the existing list
      setFilesList((prev) => [newItem, ...prev]);

      // Initialize its upload progress
      setProgressMap((prev) => ({ ...prev, [newItem.id]: 0 }));

      // Add it to the upload queue
      setUploadQueue((prev) => [...prev, newItem]);

      // Clear file input so the same file can be chosen again if needed
      e.target.value = "";

      // Start uploading queue if not already uploading
      if (!isUploading) {
         setIsUploading(true);
         // begin the queue process
         processUploadQueue([...uploadQueue, newItem]);
      }
   }

   /**
    * Upload one file directly to S3 using the presigned PUT URL returned by
    * /file/upload/initiate. XMLHttpRequest is used so upload progress and
    * cancellation continue to work.
    */
   function startUpload(item) {
      return new Promise((resolve, reject) => {
         const xhr = new XMLHttpRequest();
         xhr.open("PUT", item.uploadSignedUrl, true);

         if (item.file.type) {
            xhr.setRequestHeader("Content-Type", item.file.type);
         }

         xhr.upload.addEventListener("progress", (evt) => {
            if (evt.lengthComputable) {
               const progress = (evt.loaded / evt.total) * 100;
               setProgressMap((prev) => ({ ...prev, [item.id]: progress }));
            }
         });

         xhr.addEventListener("load", () => {
            if (xhr.status >= 200 && xhr.status < 300) {
               resolve();
               return;
            }
            reject(new Error(`Upload failed with status ${xhr.status}`));
         });

         xhr.addEventListener("error", () => {
            reject(new Error("Upload failed due to a network error"));
         });

         xhr.addEventListener("abort", () => {
            reject(new Error("Upload cancelled"));
         });

         xhr.onload = async () => {
            if (xhr.status == 200) {
               const fileUploadResponse = await uploadComplete(item.fileId);
               console.log(fileUploadResponse);
            }
         };
         setUploadXhrMap((prev) => ({ ...prev, [item.id]: xhr }));
         xhr.send(item.file);
      });
   }

   /**
    * Upload items in queue one by one
    */
   async function processUploadQueue(queue) {
      if (queue.length === 0) {
         // No more items to upload
         setIsUploading(false);
         setUploadQueue([]);
         setTimeout(() => {
            getDirectoryItems();
         }, 1000);
         return;
      }

      // Take first item
      const [currentItem, ...restQueue] = queue;

      function removeUploadItem() {
         setFilesList((prev) => prev.filter((f) => f.id !== currentItem.id));
         setProgressMap((prev) => {
            const nextProgressMap = { ...prev };
            delete nextProgressMap[currentItem.id];
            return nextProgressMap;
         });
         setUploadXhrMap((prev) => {
            const nextXhrMap = { ...prev };
            delete nextXhrMap[currentItem.id];
            return nextXhrMap;
         });
      }

      // Mark it as isUploading: true
      setFilesList((prev) =>
         prev.map((f) =>
            f.id === currentItem.id ? { ...f, isUploading: true } : f,
         ),
      );

      try {
         await startUpload(currentItem);
      } catch (error) {
         setErrorMessage(error.message);
      } finally {
         removeUploadItem();
      }

      // Move on to the next item.
      await processUploadQueue(restQueue);
   }

   /**
    * Cancel an in-progress upload
    */
   function handleCancelUpload(tempId) {
      const xhr = uploadXhrMap[tempId];
      if (xhr) {
         xhr.abort();
      }
      // Remove it from queue if still there
      setUploadQueue((prev) => prev.filter((item) => item.id !== tempId));

      // Remove from filesList
      setFilesList((prev) => prev.filter((f) => f.id !== tempId));

      // Remove from progressMap
      setProgressMap((prev) => {
         const nextProgressMap = { ...prev };
         delete nextProgressMap[tempId];
         return nextProgressMap;
      });

      // Remove from Xhr map
      setUploadXhrMap((prev) => {
         const copy = { ...prev };
         delete copy[tempId];
         return copy;
      });
   }

   /**
    * Delete a file/directory
    */
   async function handleDeleteFile(id) {
      setErrorMessage("");
      try {
         const response = await fetch(`${BASE_URL}/file/${id}`, {
            method: "DELETE",
            credentials: "include",
         });
         await handleFetchErrors(response);
         getDirectoryItems();
      } catch (error) {
         setErrorMessage(error.message);
      }
   }

   async function handleDeleteDirectory(id) {
      setErrorMessage("");
      try {
         const response = await fetch(`${BASE_URL}/directory/${id}`, {
            method: "DELETE",
            credentials: "include",
         });
         await handleFetchErrors(response);
         getDirectoryItems();
      } catch (error) {
         setErrorMessage(error.message);
      }
   }

   /**
    * Create a directory
    */
   async function handleCreateDirectory(e) {
      e.preventDefault();
      setErrorMessage("");
      try {
         const response = await fetch(`${BASE_URL}/directory/${dirId || ""}`, {
            method: "POST",
            headers: {
               dirname: newDirname,
            },
            credentials: "include",
         });
         await handleFetchErrors(response);
         setNewDirname("New Folder");
         setShowCreateDirModal(false);
         getDirectoryItems();
      } catch (error) {
         setErrorMessage(error.message);
      }
   }

   /**
    * Rename
    */
   function openRenameModal(type, id, currentName) {
      setRenameType(type);
      setRenameId(id);
      setRenameValue(currentName);
      setShowRenameModal(true);
   }

   async function handleRenameSubmit(e) {
      e.preventDefault();
      setErrorMessage("");
      try {
         const url =
            renameType === "file"
               ? `${BASE_URL}/file/${renameId}`
               : `${BASE_URL}/directory/${renameId}`;
         const response = await fetch(url, {
            method: "PATCH",
            headers: {
               "Content-Type": "application/json",
            },
            body: JSON.stringify(
               renameType === "file"
                  ? { newFilename: renameValue }
                  : { newDirName: renameValue },
            ),
            credentials: "include",
         });
         await handleFetchErrors(response);

         setShowRenameModal(false);
         setRenameValue("");
         setRenameType(null);
         setRenameId(null);
         getDirectoryItems();
      } catch (error) {
         setErrorMessage(error.message);
      }
   }

   /**
    * Context Menu
    */
   function handleContextMenu(e, id) {
      e.stopPropagation();
      e.preventDefault();
      const clickX = e.clientX;
      const clickY = e.clientY;

      if (activeContextMenu === id) {
         setActiveContextMenu(null);
      } else {
         setActiveContextMenu(id);
         setContextMenuPos({ x: clickX - 110, y: clickY });
      }
   }

   useEffect(() => {
      function handleDocumentClick() {
         setActiveContextMenu(null);
      }
      document.addEventListener("click", handleDocumentClick);
      return () => document.removeEventListener("click", handleDocumentClick);
   }, []);

   // Combine directories & files into one list for rendering
   const combinedItems = [
      ...directoriesList.map((d) => ({ ...d, isDirectory: true })),
      ...filesList.map((f) => ({ ...f, isDirectory: false })),
   ];

   const folderCount = directoriesList.length;
   const fileCount = filesList.length;
   const totalCount = combinedItems.length;

   return (
      <div className="main-layout-container">
         <div className="ambient-grid" aria-hidden="true" />
         <div className="motion-ribbon motion-ribbon-one" aria-hidden="true" />
         <div className="motion-ribbon motion-ribbon-two" aria-hidden="true" />

         <div className="directory-view">
            {/* Top error message for general errors */}
            {errorMessage &&
               errorMessage !==
                  "Directory not found or you do not have access to it!" && (
                  <div className="error-message">{errorMessage}</div>
               )}

            <DirectoryHeader
               directoryName={directoryName}
               onCreateFolderClick={() => setShowCreateDirModal(true)}
               onUploadFilesClick={() => fileInputRef.current.click()}
               fileInputRef={fileInputRef}
               handleFileSelect={handleFileSelect}
               folderCount={folderCount}
               fileCount={fileCount}
               totalCount={totalCount}
               // Disable if the user doesn't have access
               disabled={
                  errorMessage ===
                  "Directory not found or you do not have access to it!"
               }
            />

            <section
               className="drive-command-strip"
               aria-label="Drive overview"
            >
               <div className="command-copy">
                  <span className="command-kicker">Current workspace</span>
                  <strong>{directoryName}</strong>
               </div>
               <div className="command-status">
                  <span className="status-dot" aria-hidden="true" />
                  Synced locally
               </div>
            </section>

            {/* Create Directory Modal */}
            {showCreateDirModal && (
               <CreateDirectoryModal
                  newDirname={newDirname}
                  setNewDirname={setNewDirname}
                  onClose={() => setShowCreateDirModal(false)}
                  onCreateDirectory={handleCreateDirectory}
               />
            )}

            {/* Rename Modal */}
            {showRenameModal && (
               <RenameModal
                  renameType={renameType}
                  renameValue={renameValue}
                  setRenameValue={setRenameValue}
                  onClose={() => setShowRenameModal(false)}
                  onRenameSubmit={handleRenameSubmit}
               />
            )}

            {fileDetails && (
               <FileDetailsModal
                  file={fileDetails}
                  onClose={() => setFileDetails(null)}
               />
            )}

            {combinedItems.length === 0 ? (
               // Check if the error is specifically the "no access" error
               errorMessage ===
               "Directory not found or you do not have access to it!" ? (
                  <div className="empty-state">
                     <div className="empty-state-icon">!</div>
                     <p className="no-data-message">
                        Directory not found or you do not have access to it!
                     </p>
                  </div>
               ) : (
                  <div className="empty-state">
                     <div className="empty-state-icon">+</div>
                     <h2>Ready for something new?</h2>
                     <p className="no-data-message">
                        Upload files or create a folder to start building this
                        space.
                     </p>
                  </div>
               )
            ) : (
               <DirectoryList
                  items={combinedItems}
                  handleRowClick={handleRowClick}
                  activeContextMenu={activeContextMenu}
                  contextMenuPos={contextMenuPos}
                  handleContextMenu={handleContextMenu}
                  getFileIcon={getFileIcon}
                  isUploading={isUploading}
                  progressMap={progressMap}
                  handleCancelUpload={handleCancelUpload}
                  handleDeleteFile={handleDeleteFile}
                  handleDeleteDirectory={handleDeleteDirectory}
                  openRenameModal={openRenameModal}
                  onShowFileDetails={setFileDetails}
                  BASE_URL={BASE_URL}
               />
            )}
         </div>
      </div>
   );
}

export default DirectoryView;
