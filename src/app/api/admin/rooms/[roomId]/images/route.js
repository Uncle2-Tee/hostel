import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";
import { isSameOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_ROOM_IMAGES = 10;

function responseError(status, message) {
  return NextResponse.json({ error: message }, { status });
}

function isMissingStorageBucket(status, responseBody) {
  if (status === 404) return true;

  try {
    const details = JSON.parse(responseBody);
    return details.code === "NoSuchBucket" || String(details.statusCode) === "404";
  } catch {
    return false;
  }
}

function getImageExtension(type, bytes) {
  if (
    type === "image/jpeg" &&
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) return "jpg";

  if (
    type === "image/png" &&
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) return "png";

  if (
    type === "image/webp" &&
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) return "webp";

  return null;
}

function getStorageConfig() {
  const rawUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "room-images";
  if (!rawUrl || !serviceRoleKey) return null;
  if (!/^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error("SUPABASE_STORAGE_BUCKET is invalid.");
  }

  const url = new URL(rawUrl);
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("SUPABASE_URL must be an HTTPS project URL.");
  }

  return {
    baseUrl: url.origin,
    bucket,
    serviceRoleKey,
  };
}

function getStorageObjectPath(imageUrl, storage, organizationId, roomId) {
  try {
    const url = new URL(imageUrl);
    const objectPrefix = `/storage/v1/object/public/${encodeURIComponent(storage.bucket)}/${encodeURIComponent(organizationId)}/${encodeURIComponent(roomId)}/`;
    if (
      url.origin !== storage.baseUrl ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !url.pathname.startsWith(objectPrefix)
    ) {
      return null;
    }

    const encodedFilename = url.pathname.slice(objectPrefix.length);
    if (encodedFilename.includes("/")) return null;
    const filename = decodeURIComponent(encodedFilename);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i.test(filename)) {
      return null;
    }

    return `${organizationId}/${roomId}/${filename}`;
  } catch {
    return null;
  }
}

export async function POST(request, context) {
  if (!isSameOrigin(request)) return responseError(403, "Request origin is not allowed.");
  if (!process.env.DATABASE_URL) return responseError(503, "Room image uploads require a configured database.");

  try {
    const admin = await getAdminContext();
    if (!admin.user) return responseError(401, "Sign in to manage room photos.");
    if (!admin.organizationId) return responseError(403, "You do not have administrator access.");

    const { roomId } = await context.params;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(roomId)) return responseError(400, "Choose a valid room.");

    let storage;
    try {
      storage = getStorageConfig();
    } catch (error) {
      console.error("Room image storage configuration is invalid:", error.message);
      return responseError(503, "Room image storage configuration is invalid.");
    }
    if (!storage) {
      return responseError(
        503,
        "Room photo storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
      );
    }

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES + 64 * 1024) {
      return responseError(413, "Room photos must be 4 MB or smaller.");
    }

    const room = await prisma.room.findFirst({
      where: {
        id: roomId,
        floor: { block: { hostel: { organizationId: admin.organizationId } } },
      },
      select: { id: true },
    });
    if (!room) return responseError(404, "Room not found.");

    let formData;
    try {
      formData = await request.formData();
    } catch {
      return responseError(400, "Choose a valid image file.");
    }

    const file = formData.get("image");
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function" || file.size === 0) {
      return responseError(400, "Choose a room photo to upload.");
    }
    if (file.size > MAX_IMAGE_BYTES) return responseError(413, "Room photos must be 4 MB or smaller.");

    const bytes = Buffer.from(await file.arrayBuffer());
    const extension = getImageExtension(file.type, bytes);
    if (!extension) return responseError(415, "Upload a valid JPEG, PNG, or WebP image.");

    const imageCount = await prisma.roomImage.count({ where: { roomId } });
    if (imageCount >= MAX_ROOM_IMAGES) {
      return responseError(409, "A room can have up to 10 photos.");
    }

    const objectPath = `${admin.organizationId}/${roomId}/${randomUUID()}.${extension}`;
    const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
    const bucketPath = encodeURIComponent(storage.bucket);
    const objectUrl = `${storage.baseUrl}/storage/v1/object/${bucketPath}/${encodedPath}`;
    const publicUrl = `${storage.baseUrl}/storage/v1/object/public/${bucketPath}/${encodedPath}`;
    const storageHeaders = {
      apikey: storage.serviceRoleKey,
      Authorization: `Bearer ${storage.serviceRoleKey}`,
    };

    const upload = await fetch(objectUrl, {
      method: "POST",
      headers: {
        ...storageHeaders,
        "Content-Type": file.type,
        "Cache-Control": "3600",
        "x-upsert": "false",
      },
      body: bytes,
      signal: AbortSignal.timeout(30000),
    });
    if (!upload.ok) {
      const uploadError = await upload.text();
      console.error("Supabase room photo upload failed:", {
        status: upload.status,
        response: uploadError.slice(0, 500),
      });

      if (isMissingStorageBucket(upload.status, uploadError)) {
        return responseError(
          502,
          `Supabase Storage bucket "${storage.bucket}" was not found. Apply the database migrations or create that public bucket in Supabase Storage.`
        );
      }
      if (upload.status === 401 || upload.status === 403) {
        return responseError(
          502,
          "Supabase Storage rejected the server credentials. Check that SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY belong to the same project."
        );
      }
      if (upload.status === 413) {
        return responseError(413, "The Supabase Storage bucket limit is below the 4 MB room photo limit.");
      }
      if (upload.status === 415) {
        return responseError(415, "The Supabase Storage bucket does not allow this image format.");
      }
      return responseError(502, `Supabase Storage rejected the photo upload (HTTP ${upload.status}). Check the server logs.`);
    }

    try {
      const image = await prisma.$transaction(async (transaction) => {
        const lastImage = await transaction.roomImage.aggregate({
          where: { roomId },
          _max: { position: true },
        });
        const createdImage = await transaction.roomImage.create({
          data: {
            roomId,
            url: publicUrl,
            position: (lastImage._max.position ?? -1) + 1,
          },
          select: { id: true, url: true, position: true },
        });
        await transaction.auditLog.create({
          data: {
            actorId: admin.user.id,
            action: "ROOM_IMAGE_UPLOADED",
            entityType: "RoomImage",
            entityId: createdImage.id,
            metadata: { roomId },
          },
        });
        return createdImage;
      });

      return NextResponse.json({ message: "Room photo uploaded.", image });
    } catch (error) {
      try {
        const cleanup = await fetch(objectUrl, {
          method: "DELETE",
          headers: {
            ...storageHeaders,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prefixes: [objectPath] }),
          signal: AbortSignal.timeout(10000),
        });
        if (!cleanup.ok) console.error("Could not clean up an unrecorded room photo:", cleanup.status);
      } catch (cleanupError) {
        console.error("Could not clean up an unrecorded room photo:", cleanupError.message);
      }
      throw error;
    }
  } catch (error) {
    console.error("Room photo upload failed:", error);
    return responseError(503, "Could not upload the room photo.");
  }
}

export async function DELETE(request, context) {
  if (!isSameOrigin(request)) return responseError(403, "Request origin is not allowed.");
  if (!process.env.DATABASE_URL) return responseError(503, "Room image removal requires a configured database.");

  try {
    const admin = await getAdminContext();
    if (!admin.user) return responseError(401, "Sign in to manage room photos.");
    if (!admin.organizationId) return responseError(403, "You do not have administrator access.");

    const { roomId } = await context.params;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(roomId)) return responseError(400, "Choose a valid room.");

    let body;
    try {
      body = await request.json();
    } catch {
      return responseError(400, "Choose a valid room photo.");
    }
    if (typeof body?.imageId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(body.imageId)) {
      return responseError(400, "Choose a valid room photo.");
    }

    let storage;
    try {
      storage = getStorageConfig();
    } catch (error) {
      console.error("Room image storage configuration is invalid:", error.message);
      return responseError(503, "Room image storage configuration is invalid.");
    }
    if (!storage) {
      return responseError(
        503,
        "Room photo storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
      );
    }

    const image = await prisma.roomImage.findFirst({
      where: {
        id: body.imageId,
        roomId,
        room: { floor: { block: { hostel: { organizationId: admin.organizationId } } } },
      },
      select: { id: true, url: true },
    });
    if (!image) return responseError(404, "Room photo not found.");

    const objectPath = getStorageObjectPath(image.url, storage, admin.organizationId, roomId);
    if (!objectPath) {
      return responseError(409, "This room photo cannot be safely removed from storage.");
    }

    const storageUrl = `${storage.baseUrl}/storage/v1/object/${encodeURIComponent(storage.bucket)}`;
    const storageHeaders = {
      apikey: storage.serviceRoleKey,
      Authorization: `Bearer ${storage.serviceRoleKey}`,
      "Content-Type": "application/json",
    };
    const removal = await fetch(storageUrl, {
      method: "DELETE",
      headers: storageHeaders,
      body: JSON.stringify({ prefixes: [objectPath] }),
      signal: AbortSignal.timeout(30000),
    });
    if (!removal.ok) {
      const removalError = await removal.text();
      console.error("Supabase room photo removal failed:", {
        status: removal.status,
        response: removalError.slice(0, 500),
      });

      if (isMissingStorageBucket(removal.status, removalError)) {
        return responseError(502, `Supabase Storage bucket "${storage.bucket}" was not found.`);
      }
      if (removal.status === 401 || removal.status === 403) {
        return responseError(
          502,
          "Supabase Storage rejected the server credentials. Check that SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY belong to the same project."
        );
      }
      return responseError(502, `Supabase Storage could not remove the photo (HTTP ${removal.status}). Check the server logs.`);
    }

    const deleted = await prisma.$transaction(async (transaction) => {
      const currentImage = await transaction.roomImage.findFirst({
        where: {
          id: image.id,
          roomId,
          url: image.url,
          room: { floor: { block: { hostel: { organizationId: admin.organizationId } } } },
        },
        select: { id: true },
      });
      if (!currentImage) return false;

      await transaction.roomImage.delete({ where: { id: currentImage.id } });
      await transaction.auditLog.create({
        data: {
          actorId: admin.user.id,
          action: "ROOM_IMAGE_DELETED",
          entityType: "RoomImage",
          entityId: currentImage.id,
          metadata: { roomId },
        },
      });
      return true;
    });

    if (!deleted) return responseError(409, "This room photo changed while it was being removed. Refresh and try again.");
    return NextResponse.json({ message: "Room photo removed." });
  } catch (error) {
    console.error("Room photo removal failed:", error);
    return responseError(503, "Could not remove the room photo.");
  }
}
