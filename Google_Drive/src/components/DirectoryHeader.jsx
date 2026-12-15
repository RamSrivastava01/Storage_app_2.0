import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
   FaCloud,
   FaFolderPlus,
   FaUpload,
   FaUser,
   FaSignOutAlt,
   FaSignInAlt,
   FaLayerGroup,
   FaFolder,
   FaFileAlt,
   FaUsers,
} from "react-icons/fa";

function formatStorageSize(bytes) {
   if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";

   const units = ["B", "KB", "MB", "GB", "TB"];
   const unitIndex = Math.min(
      Math.floor(Math.log(bytes) / Math.log(1024)),
      units.length - 1,
   );
   const value = bytes / 1024 ** unitIndex;

   return `${value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

function DirectoryHeader({
   directoryName,
   onCreateFolderClick,
   onUploadFilesClick,
   fileInputRef,
   handleFileSelect,
   folderCount,
   fileCount,
   totalCount,
   disabled = false,
}) {
   // Use a constant for the API base URL
   const BASE_URL = `${window.location.protocol}//${window.location.hostname}:4000`;

   const [showUserMenu, setShowUserMenu] = useState(false);
   const [loggedIn, setLoggedIn] = useState(false);
   const [userName, setUserName] = useState("Guest User");
   const [userEmail, setUserEmail] = useState("guest@example.com");
   const [picture, setPicture] = useState("");
   const [storageUsage, setStorageUsage] = useState({
      usedBytes: 0,
      totalBytes: 0,
   });

   const userMenuRef = useRef(null);
   const navigate = useNavigate();

   // -------------------------------------------
   // 1. Fetch user info from /user on mount
   // -------------------------------------------
   useEffect(() => {
      async function fetchUser() {
         try {
            const response = await fetch(`${BASE_URL}/user`, {
               credentials: "include",
            });
            if (response.ok) {
               const data = await response.json();
               // Set user info if logged in
               setUserName(data.name);
               setUserEmail(data.email);
               setPicture(data.picture);
               // `size` is the total quota and `usedSize` is the used quota.
               // The two alternatives keep the UI compatible with the current
               // response names while the backend is being updated.
               const totalBytes = Number(
                  data.size ?? data.maxStorageInBytes ?? 0,
               );
               const usedBytes = Number(
                  data.usedSize ?? data.userStorageInBytes ?? 0,
               );
               setStorageUsage({
                  totalBytes:
                     Number.isFinite(totalBytes) && totalBytes > 0
                        ? totalBytes
                        : 0,
                  usedBytes: Number.isFinite(usedBytes)
                     ? Math.max(usedBytes, 0)
                     : 0,
               });
               setLoggedIn(true);
            } else if (response.status === 401) {
               // User not logged in
               setUserName("Guest User");
               setUserEmail("guest@example.com");
               setLoggedIn(false);
            } else {
               // Handle other error statuses if needed
               console.error("Error fetching user info:", response.status);
            }
         } catch (err) {
            console.error("Error fetching user info:", err);
         }
      }
      fetchUser();
   }, [BASE_URL]);

   // -------------------------------------------
   // 2. Toggle user menu
   // -------------------------------------------
   const handleUserIconClick = () => {
      setShowUserMenu((prev) => !prev);
   };

   // -------------------------------------------
   // 3. Logout handler
   // -------------------------------------------
   const handleLogout = async () => {
      try {
         const response = await fetch(`${BASE_URL}/user/logout`, {
            method: "POST",
            credentials: "include",
         });
         if (response.ok) {
            console.log("Logged out successfully");
            // Optionally reset local state
            setLoggedIn(false);
            setUserName("Guest User");
            setUserEmail("guest@example.com");
            navigate("/login");
         } else {
            console.error("Logout failed");
         }
      } catch (err) {
         console.error("Logout error:", err);
      } finally {
         setShowUserMenu(false);
      }
   };

   // Logout all handler

   const handleLogoutAll = async () => {
      try {
         const response = await fetch(`${BASE_URL}/user/logout-all`, {
            method: "POST",
            credentials: "include",
         });
         if (response.ok) {
            console.log("Logged out successfully");
            // Optionally reset local state
            setLoggedIn(false);
            setUserName("Guest User");
            setUserEmail("guest@example.com");
            navigate("/login");
         } else {
            console.error("Logout failed");
         }
      } catch (err) {
         console.error("Logout error:", err);
      } finally {
         setShowUserMenu(false);
      }
   };
   // -------------------------------------------
   // 4. Close menu on outside click
   // -------------------------------------------
   useEffect(() => {
      function handleDocumentClick(e) {
         if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
            setShowUserMenu(false);
         }
      }
      document.addEventListener("mousedown", handleDocumentClick);
      return () => {
         document.removeEventListener("mousedown", handleDocumentClick);
      };
   }, []);

   const usedPercentage =
      storageUsage.totalBytes > 0
         ? Math.min(
              (storageUsage.usedBytes / storageUsage.totalBytes) * 100,
              100,
           )
         : 0;

   return (
      <header className="directory-header">
         <div className="brand-block">
            <div className="brand-mark">
               <FaCloud />
            </div>
            <div>
               <span className="eyebrow">Storage App</span>
               <h1>{directoryName}</h1>
            </div>
         </div>

         <div className="drive-stats" aria-label="Directory summary">
            <span>
               <FaLayerGroup />
               {totalCount} items
            </span>
            <span>
               <FaFolder />
               {folderCount} folders
            </span>
            <span>
               <FaFileAlt />
               {fileCount} files
            </span>
         </div>

         <div className="header-links">
            <button
               className="action-button"
               title="User access"
               onClick={() => navigate("/users")}
            >
               <FaUsers />
               <span>Users</span>
            </button>
            {/* Create Folder (icon button) */}
            <button
               className="action-button"
               title="Create Folder"
               onClick={onCreateFolderClick}
               disabled={disabled}
            >
               <FaFolderPlus />
               <span>New Folder</span>
            </button>

            {/* Upload Files (icon button) */}
            <button
               className="action-button primary-action"
               title="Upload Files"
               onClick={onUploadFilesClick}
               disabled={disabled}
            >
               <FaUpload />
               <span>Upload</span>
            </button>

            {/* Hidden file input */}
            <input
               ref={fileInputRef}
               id="file-upload"
               type="file"
               style={{ display: "none" }}
               onChange={handleFileSelect}
            />

            {/* User Icon & Dropdown Menu */}
            <div className="user-menu-container" ref={userMenuRef}>
               <button
                  className="icon-button"
                  title="User Menu"
                  onClick={handleUserIconClick}
                  disabled={disabled}
               >
                  {picture ? (
                     <img className="userPicture" src={picture} />
                  ) : (
                     <FaUser />
                  )}
               </button>

               {showUserMenu && (
                  <div className="user-menu">
                     {loggedIn ? (
                        <>
                           {/* Display name & email if logged in */}
                           <div className="user-menu-item user-info">
                              <span className="user-name">{userName}</span>
                              <span className="user-email">{userEmail}</span>
                           </div>
                           <div className="user-menu-divider" />
                           <section
                              className="storage-usage-card"
                              aria-label="Storage usage"
                           >
                              <div className="storage-usage-heading">
                                 <div>
                                    <span className="storage-kicker">
                                       Storage usage
                                    </span>
                                    <strong>
                                       {formatStorageSize(
                                          storageUsage.usedBytes,
                                       )}{" "}
                                       used of{" "}
                                       {formatStorageSize(
                                          storageUsage.totalBytes,
                                       )}
                                    </strong>
                                 </div>
                                 <span className="storage-percentage">
                                    {usedPercentage.toFixed(
                                       usedPercentage >= 10 ? 0 : 1,
                                    )}
                                    %
                                 </span>
                              </div>
                              <div
                                 className="storage-progress-track"
                                 role="progressbar"
                                 aria-valuemin="0"
                                 aria-valuemax={storageUsage.totalBytes}
                                 aria-valuenow={Math.min(
                                    storageUsage.usedBytes,
                                    storageUsage.totalBytes,
                                 )}
                                 aria-label={`${formatStorageSize(storageUsage.usedBytes)} of ${formatStorageSize(storageUsage.totalBytes)} used`}
                              >
                                 <div
                                    className="storage-progress-value"
                                    style={{ width: `${usedPercentage}%` }}
                                 />
                              </div>
                              <p>
                                 {formatStorageSize(
                                    Math.max(
                                       storageUsage.totalBytes -
                                          storageUsage.usedBytes,
                                       0,
                                    ),
                                 )}{" "}
                                 remaining
                              </p>
                           </section>
                           <div className="user-menu-divider" />
                           <div
                              className="user-menu-item login-btn"
                              onClick={handleLogout}
                           >
                              <FaSignOutAlt className="menu-item-icon" />
                              <span>Logout</span>
                           </div>
                           <div
                              className="user-menu-item login-btn"
                              onClick={handleLogoutAll}
                           >
                              <FaSignOutAlt className="menu-item-icon" />
                              <span>Logout from all devices</span>
                           </div>
                        </>
                     ) : (
                        <>
                           {/* Show Login if not logged in */}
                           <div
                              className="user-menu-item login-btn"
                              onClick={() => {
                                 navigate("/login");
                                 setShowUserMenu(false);
                              }}
                           >
                              <FaSignInAlt className="menu-item-icon" />
                              <span>Login</span>
                           </div>
                        </>
                     )}
                  </div>
               )}
            </div>
         </div>
      </header>
   );
}

export default DirectoryHeader;
