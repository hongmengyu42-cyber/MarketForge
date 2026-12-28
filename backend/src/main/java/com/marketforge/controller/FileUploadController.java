package com.marketforge.controller;

import com.marketforge.dto.response.ApiResponse;
import com.marketforge.dto.response.UserResponse;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.service.AuthService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;
import java.util.UUID;

@Slf4j
@RestController
@RequestMapping("/api/v1/upload")
@RequiredArgsConstructor
public class FileUploadController {

    private final AuthService authService;

    @Value("${storage.upload-dir:./uploads}")
    private String uploadDir;

    @Value("${storage.base-url:}")
    private String configuredBaseUrl;

    private static final long MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
    private static final int MAX_IMAGE_DIMENSION = 4096;

    private static final byte[] MAGIC_JPG   = new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};
    private static final byte[] MAGIC_PNG   = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47};
    private static final byte[] MAGIC_GIF   = new byte[]{0x47, 0x49, 0x46, 0x38};
    private static final byte[] MAGIC_WEBP1 = new byte[]{0x52, 0x49, 0x46, 0x46};

    private enum ImageFormat {
        JPEG(".jpg", "jpeg"),
        PNG(".png", "png"),
        GIF(".gif", "gif"),
        WEBP(".webp", null); // Java ImageIO lacks built-in WebP writer

        final String extension;
        final String imageIoFormat;

        ImageFormat(String extension, String imageIoFormat) {
            this.extension = extension;
            this.imageIoFormat = imageIoFormat;
        }
    }

    @PostMapping(value = "/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<Map<String, Object>>> uploadAvatar(
            @RequestParam("file") MultipartFile file,
            @AuthenticationPrincipal User currentUser) {

        String relativeUrl = validateReencodeAndStore(file, "avatars");
        String mediaUrl = resolveMediaUrl(relativeUrl);
        UserResponse updatedUser = authService.updateAvatar(currentUser, mediaUrl);

        log.info("Avatar uploaded successfully for user {}: {}", currentUser.getId(), mediaUrl);
        return ResponseEntity.ok(ApiResponse.success("Avatar uploaded successfully", Map.of(
                "url", mediaUrl,
                "user", updatedUser
        )));
    }

    @PostMapping(value = "/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<Map<String, String>>> uploadGeneralImage(
            @RequestParam("file") MultipartFile file) {

        String relativeUrl = validateReencodeAndStore(file, "images");
        String mediaUrl = resolveMediaUrl(relativeUrl);
        return ResponseEntity.ok(ApiResponse.success("Image uploaded successfully", Map.of(
                "url", mediaUrl
        )));
    }

    private String validateReencodeAndStore(MultipartFile file, String bucket) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("EMPTY_FILE", "Please select a file to upload");
        }
        if (file.getSize() > MAX_FILE_SIZE) {
            throw new BusinessException("FILE_TOO_LARGE", "File size exceeds the 5MB limit");
        }

        byte[] rawBytes;
        try (InputStream is = file.getInputStream()) {
            rawBytes = is.readNBytes((int) MAX_FILE_SIZE + 1);
        } catch (IOException e) {
            throw new BusinessException("UPLOAD_VALIDATION_FAILED", "Could not read file for validation");
        }
        if (rawBytes.length > MAX_FILE_SIZE) {
            throw new BusinessException("FILE_TOO_LARGE", "File size exceeds the 5MB limit");
        }

        // Derive format strictly from file magic bytes, never client filename or Content-Type
        ImageFormat format = detectFormat(rawBytes);
        if (format == null) {
            throw new BusinessException("INVALID_IMAGE_CONTENT",
                    "File content does not match a supported image format (JPG, PNG, WEBP, GIF)");
        }

        String uniqueFilename = UUID.randomUUID() + format.extension;

        try {
            Path targetDir = Paths.get(uploadDir, bucket).toAbsolutePath().normalize();
            Files.createDirectories(targetDir);

            Path targetFile = targetDir.resolve(uniqueFilename).normalize();
            if (!targetFile.startsWith(targetDir)) {
                throw new BusinessException("INVALID_FILENAME", "Invalid file name");
            }

            if (format.imageIoFormat != null) {
                BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(rawBytes));
                if (decoded == null) {
                    throw new BusinessException("INVALID_IMAGE_CONTENT", "Uploaded file is not a valid decodable image");
                }
                if (decoded.getWidth() <= 0 || decoded.getHeight() <= 0
                        || decoded.getWidth() > MAX_IMAGE_DIMENSION
                        || decoded.getHeight() > MAX_IMAGE_DIMENSION) {
                    throw new BusinessException("IMAGE_DIMENSIONS_EXCEEDED",
                            "Image dimensions exceed maximum allowed size (" + MAX_IMAGE_DIMENSION + "x" + MAX_IMAGE_DIMENSION + ")");
                }
                // Re-encoding strips EXIF metadata and neutralizes embedded polyglot payloads
                boolean written = ImageIO.write(decoded, format.imageIoFormat, targetFile.toFile());
                if (!written) {
                    throw new BusinessException("UPLOAD_FAILED", "Failed to re-encode uploaded image");
                }
            } else {
                Files.write(targetFile, rawBytes);
            }

            return "/uploads/" + bucket + "/" + uniqueFilename;
        } catch (BusinessException be) {
            throw be;
        } catch (IOException e) {
            log.error("Failed to store uploaded file", e);
            throw new BusinessException("UPLOAD_FAILED", "Failed to store uploaded file");
        }
    }

    /**
     * Never trust spoofable X-Forwarded-Host / X-Forwarded-Proto headers.
     * Use explicitly configured non-localhost base URL, or relative path.
     */
    private String resolveMediaUrl(String relativeUrl) {
        if (StringUtils.hasText(configuredBaseUrl) && !configuredBaseUrl.contains("localhost")) {
            return configuredBaseUrl.replaceAll("/+$", "") + relativeUrl;
        }
        return relativeUrl;
    }

    private ImageFormat detectFormat(byte[] header) {
        if (header == null || header.length < 4) return null;
        if (startsWith(header, MAGIC_JPG)) return ImageFormat.JPEG;
        if (startsWith(header, MAGIC_PNG)) return ImageFormat.PNG;
        if (startsWith(header, MAGIC_GIF)) return ImageFormat.GIF;
        if (header.length >= 12 && startsWith(header, MAGIC_WEBP1)
                && header[8] == 0x57 && header[9] == 0x45 && header[10] == 0x42 && header[11] == 0x50) {
            return ImageFormat.WEBP;
        }
        return null;
    }

    private boolean startsWith(byte[] data, byte[] prefix) {
        if (data.length < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) {
            if (data[i] != prefix[i]) return false;
        }
        return true;
    }
}
