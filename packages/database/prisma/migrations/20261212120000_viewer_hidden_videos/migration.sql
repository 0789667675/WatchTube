CREATE TABLE "ViewerHiddenVideo" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "videoId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ViewerHiddenVideo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ViewerHiddenVideo_userId_videoId_key" ON "ViewerHiddenVideo"("userId", "videoId");
CREATE INDEX "ViewerHiddenVideo_userId_createdAt_idx" ON "ViewerHiddenVideo"("userId", "createdAt");

ALTER TABLE "ViewerHiddenVideo" ADD CONSTRAINT "ViewerHiddenVideo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ViewerHiddenVideo" ADD CONSTRAINT "ViewerHiddenVideo_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
