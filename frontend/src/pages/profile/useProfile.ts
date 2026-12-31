import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { authApi, listingsApi, uploadApi, portfolioApi, assessmentsApi } from '@/api';
import { useAuthStore } from '@/store';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { parseUsdInputToCentsStrict } from '@/utils';
import toast from 'react-hot-toast';
import type { Listing, PortfolioItem, UserSkillBadge } from '@/types';
import { COVER_PRESETS } from './profilePresets';

export function useProfile() {
  const { user, updateUser } = useAuthStore();
  const featureFlags = useFeatureFlags();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'overview' | 'edit' | 'portfolio' | 'badges' | 'security'>('overview');

  // Fetch latest authenticated user details
  const { data: meData, refetch: refetchMe } = useQuery({
    queryKey: ['me'],
    queryFn: () => authApi.me(),
  });
  const profileUser = meData?.data?.data || user;

  // Fetch seller listings if seller
  const isSeller = profileUser?.isSeller || !!profileUser?.sellerProfile;
  const { data: listingsData } = useQuery({
    queryKey: ['my-profile-listings'],
    queryFn: () => listingsApi.getMine(),
    enabled: isSeller,
  });
  const myListings: Listing[] = listingsData?.data?.data?.content || [];

  // Fetch my portfolio items
  const { data: portfolioData } = useQuery({
    queryKey: ['my-portfolio'],
    queryFn: () => portfolioApi.getMy(),
  });
  const myPortfolio: PortfolioItem[] = portfolioData?.data?.data || [];

  // Fetch my skill badges (only when assessments flag is ON)
  const { data: badgesData } = useQuery({
    queryKey: ['my-skill-badges'],
    queryFn: () => assessmentsApi.getMyBadges(),
    enabled: featureFlags.assessmentsEnabled,
  });
  const myBadges: UserSkillBadge[] = badgesData?.data?.data || [];

  // Portfolio form modal state
  const [isPortfolioModalOpen, setIsPortfolioModalOpen] = useState(false);
  const [editingPortfolioId, setEditingPortfolioId] = useState<number | null>(null);
  const [portfolioTitle, setPortfolioTitle] = useState('');
  const [portfolioDesc, setPortfolioDesc] = useState('');
  const [portfolioProjectUrl, setPortfolioProjectUrl] = useState('');
  const [portfolioThumbUrl, setPortfolioThumbUrl] = useState('');
  const [portfolioSkills, setPortfolioSkills] = useState('');
  const [portfolioDate, setPortfolioDate] = useState('');

  // Edit profile form state
  const [name, setName] = useState(profileUser?.name || '');
  const [displayName, setDisplayName] = useState(profileUser?.sellerProfile?.displayName || '');
  const [phone, setPhone] = useState(profileUser?.phone || '');
  const [bio, setBio] = useState(profileUser?.sellerProfile?.bio || '');
  const [hourlyRate, setHourlyRate] = useState<number | ''>(
    profileUser?.sellerProfile?.hourlyRate != null ? profileUser.sellerProfile.hourlyRate / 100 : ''
  );
  const currentAvatar = profileUser?.avatarUrl || profileUser?.sellerProfile?.avatarUrl || '';
  const [avatarUrl, setAvatarUrl] = useState(currentAvatar);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [cachedAvatarLoadError, setCachedAvatarLoadError] = useState(false);
  const [editAvatarLoadError, setEditAvatarLoadError] = useState(false);
  const [cachedEditAvatarLoadError, setCachedEditAvatarLoadError] = useState(false);

  useEffect(() => {
    setAvatarLoadError(false);
    setCachedAvatarLoadError(false);
  }, [currentAvatar]);

  useEffect(() => {
    setEditAvatarLoadError(false);
    setCachedEditAvatarLoadError(false);
  }, [avatarUrl]);

  // Fallback to locally cached avatar if the backend container disk wiped the uploaded file (e.g. Render redeploy)
  const cachedLocalAvatar = profileUser?.id ? localStorage.getItem(`mf_avatar_${profileUser.id}`) : null;
  const heroAvatarToRender = (!avatarLoadError && currentAvatar)
    ? currentAvatar
    : (!cachedAvatarLoadError && cachedLocalAvatar ? cachedLocalAvatar : null);
  const editAvatarToRender = (!editAvatarLoadError && avatarUrl)
    ? avatarUrl
    : (!cachedEditAvatarLoadError && cachedLocalAvatar ? cachedLocalAvatar : null);

  // Avatar Modal State
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [avatarModalTab, setAvatarModalTab] = useState<'upload' | 'preset' | 'url'>('upload');
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [isCropping, setIsCropping] = useState(false);
  const [cropImageSrc, setCropImageSrcState] = useState<string | null>(null);
  const cropBlobUrlRef = useRef<string | null>(null);

  const setCropImageSrc = (nextSrc: string | null) => {
    if (cropBlobUrlRef.current && cropBlobUrlRef.current !== nextSrc) {
      URL.revokeObjectURL(cropBlobUrlRef.current);
      cropBlobUrlRef.current = null;
    }
    if (nextSrc && nextSrc.startsWith('blob:')) {
      cropBlobUrlRef.current = nextSrc;
    }
    setCropImageSrcState(nextSrc);
  };

  useEffect(() => {
    return () => {
      if (cropBlobUrlRef.current) {
        URL.revokeObjectURL(cropBlobUrlRef.current);
        cropBlobUrlRef.current = null;
      }
    };
  }, []);

  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [coverPreset, setCoverPreset] = useState(() => localStorage.getItem('mf_cover_preset') || 'c1');
  const [isCoverModalOpen, setIsCoverModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeCoverClass = COVER_PRESETS.find((p) => p.id === coverPreset)?.class || COVER_PRESETS[0].class;

  const safeCacheAvatar = (userId: number | undefined, value: string) => {
    if (!userId) return;
    try {
      localStorage.setItem(`mf_avatar_${userId}`, value);
    } catch {
      // Ignore QuotaExceededError on mobile/private storage
    }
  };

  const handleShareProfile = () => {
    const shareUrl = profileUser?.sellerProfile?.id
      ? `${window.location.origin}/sellers/${profileUser.sellerProfile.id}`
      : `${window.location.origin}/services`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(shareUrl)
        .then(() => {
          toast.success(
            profileUser?.sellerProfile?.id
              ? 'Public freelancer profile link copied to clipboard!'
              : 'Marketplace link copied to clipboard!'
          );
        })
        .catch(() => {
          toast.error('Unable to copy link automatically');
        });
    } else {
      toast.error('Clipboard access is unavailable');
    }
  };

  const calculateProfileStrength = () => {
    let score = 30;
    if (profileUser?.emailVerifiedAt || profileUser?.authProvider === 'GOOGLE') score += 25;
    if (profileUser?.avatarUrl || profileUser?.sellerProfile?.avatarUrl) score += 20;
    if (profileUser?.sellerProfile?.bio || bio) score += 15;
    if (profileUser?.phone || phone) score += 10;
    return Math.min(100, score);
  };
  const profileStrength = calculateProfileStrength();

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (profileUser) {
      setName(profileUser.name || '');
      setPhone(profileUser.phone || '');
      const userPic = profileUser.avatarUrl || profileUser.sellerProfile?.avatarUrl || '';
      setAvatarUrl(userPic);
      if (profileUser.sellerProfile) {
        setDisplayName(profileUser.sellerProfile.displayName || '');
        setBio(profileUser.sellerProfile.bio || '');
        setHourlyRate(profileUser.sellerProfile.hourlyRate != null ? profileUser.sellerProfile.hourlyRate / 100 : '');
      }
    }
  }, [profileUser]);

  // Avatar management methods
  const processSelectedFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose a valid image file (PNG, JPG, WEBP, or GIF)');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size exceeds 5MB limit');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setCropImageSrc(objectUrl);
    setIsCropping(true);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    setIsUploading(true);
    try {
      // 1. Cache Base64 data URL in localStorage so it persists even if the backend container disk is wiped on Render redeploy
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64Data = reader.result as string;
        safeCacheAvatar(profileUser?.id, base64Data);
      };
      reader.readAsDataURL(croppedBlob);

      const croppedFile = new File([croppedBlob], 'avatar.png', { type: 'image/png' });
      const res = await uploadApi.uploadAvatar(croppedFile);
      const updatedUser = res.data?.data?.user;
      const uploadedUrl = res.data?.data?.url;
      if (updatedUser) {
        updateUser(updatedUser);
      } else if (uploadedUrl) {
        updateUser({ avatarUrl: uploadedUrl });
      }
      setAvatarUrl(uploadedUrl);
      setAvatarLoadError(false);
      setCachedAvatarLoadError(false);
      refetchMe();
      toast.success('Profile picture cropped and updated successfully!');
      setIsCropping(false);
      setCropImageSrc(null);
      setIsAvatarModalOpen(false);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to upload cropped avatar';
      toast.error(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleApplyPreset = async (presetUrl: string) => {
    setIsUploading(true);
    try {
      safeCacheAvatar(profileUser?.id, presetUrl);
      const res = await authApi.updateAvatar(presetUrl);
      const updatedUser = res.data?.data;
      if (updatedUser) {
        updateUser(updatedUser);
      } else {
        updateUser({ avatarUrl: presetUrl });
      }
      setAvatarUrl(presetUrl);
      setAvatarLoadError(false);
      setCachedAvatarLoadError(false);
      refetchMe();
      toast.success('Profile avatar updated!');
      setIsAvatarModalOpen(false);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to update avatar';
      toast.error(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleApplyCustomUrl = async () => {
    const trimmed = customUrlInput.trim();
    if (!trimmed) {
      toast.error('Please enter an image URL');
      return;
    }
    setIsUploading(true);
    try {
      safeCacheAvatar(profileUser?.id, trimmed);
      const res = await authApi.updateAvatar(trimmed);
      const updatedUser = res.data?.data;
      if (updatedUser) {
        updateUser(updatedUser);
      } else {
        updateUser({ avatarUrl: trimmed });
      }
      setAvatarUrl(trimmed);
      setAvatarLoadError(false);
      setCachedAvatarLoadError(false);
      refetchMe();
      toast.success('Profile avatar updated!');
      setIsAvatarModalOpen(false);
      setCustomUrlInput('');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to update avatar';
      toast.error(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!window.confirm('Are you sure you want to remove your profile picture?')) return;
    setIsUploading(true);
    try {
      if (profileUser?.id) {
        localStorage.removeItem(`mf_avatar_${profileUser.id}`);
      }
      const res = await authApi.updateAvatar(null);
      const updatedUser = res.data?.data;
      if (updatedUser) {
        updateUser(updatedUser);
      } else {
        updateUser({ avatarUrl: undefined });
      }
      setAvatarUrl('');
      setAvatarLoadError(false);
      setCachedAvatarLoadError(false);
      refetchMe();
      toast.success('Avatar removed');
      setIsAvatarModalOpen(false);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to remove avatar';
      toast.error(msg);
    } finally {
      setIsUploading(false);
    }
  };

  // Update Profile Mutation
  const updateProfileMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => authApi.updateProfile(data),
    onSuccess: (res) => {
      const updated = res.data.data;
      updateUser(updated);
      refetchMe();
      toast.success('Profile updated successfully!');
      setActiveTab('overview');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to update profile';
      toast.error(msg);
    },
  });

  // Change Password Mutation
  const changePasswordMutation = useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string; newPasswordConfirmation: string }) =>
      authApi.updatePassword(data),
    onSuccess: () => {
      toast.success('Password changed successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setActiveTab('overview');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to change password';
      toast.error(msg);
    },
  });

  // Portfolio Mutations & Handlers
  const savePortfolioMutation = useMutation({
    mutationFn: (data: { id?: number; body: Record<string, unknown> }) => {
      if (data.id) {
        return portfolioApi.update(data.id, data.body);
      }
      return portfolioApi.create(data.body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-portfolio'] });
      toast.success(editingPortfolioId ? 'Portfolio project updated!' : 'Portfolio project added!');
      setIsPortfolioModalOpen(false);
      resetPortfolioForm();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to save portfolio project';
      toast.error(msg);
    },
  });

  const deletePortfolioMutation = useMutation({
    mutationFn: (id: number) => portfolioApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-portfolio'] });
      toast.success('Portfolio project removed');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to delete portfolio project';
      toast.error(msg);
    },
  });

  const resetPortfolioForm = () => {
    setEditingPortfolioId(null);
    setPortfolioTitle('');
    setPortfolioDesc('');
    setPortfolioProjectUrl('');
    setPortfolioThumbUrl('');
    setPortfolioSkills('');
    setPortfolioDate('');
  };

  const handleOpenAddPortfolio = () => {
    resetPortfolioForm();
    setIsPortfolioModalOpen(true);
  };

  const handleOpenEditPortfolio = (item: PortfolioItem) => {
    setEditingPortfolioId(item.id);
    setPortfolioTitle(item.title);
    setPortfolioDesc(item.description || '');
    setPortfolioProjectUrl(item.projectUrl || '');
    setPortfolioThumbUrl(item.thumbnailUrl || '');
    setPortfolioSkills(item.skills ? item.skills.join(', ') : '');
    setPortfolioDate(item.completionDate || '');
    setIsPortfolioModalOpen(true);
  };

  const handleSavePortfolioSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!portfolioTitle.trim()) {
      toast.error('Project title is required');
      return;
    }
    const skillsList = portfolioSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    savePortfolioMutation.mutate({
      id: editingPortfolioId || undefined,
      body: {
        title: portfolioTitle.trim(),
        description: portfolioDesc.trim(),
        projectUrl: portfolioProjectUrl.trim() || undefined,
        thumbnailUrl: portfolioThumbUrl.trim() || undefined,
        skills: skillsList,
        completionDate: portfolioDate.trim() || undefined,
      },
    });
  };

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let hourlyRateCents: number | null = null;
    if (hourlyRate !== '') {
      try {
        hourlyRateCents = parseUsdInputToCentsStrict(hourlyRate);
      } catch (err) {
        toast.error((err as Error).message);
        return;
      }
    }
    updateProfileMutation.mutate({
      name: name.trim(),
      phone: phone.trim() || null,
      displayName: displayName.trim() || name.trim(),
      bio: bio.trim(),
      avatarUrl: avatarUrl.trim() || null,
      hourlyRate: hourlyRateCents,
    });
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match');
      return;
    }
    changePasswordMutation.mutate({
      currentPassword,
      newPassword,
      newPasswordConfirmation: confirmPassword,
    });
  };

  return {
    user,
    featureFlags,
    activeTab,
    setActiveTab,
    profileUser,
    isSeller,
    myListings,
    myPortfolio,
    myBadges,
    isPortfolioModalOpen,
    setIsPortfolioModalOpen,
    editingPortfolioId,
    setEditingPortfolioId,
    portfolioTitle,
    setPortfolioTitle,
    portfolioDesc,
    setPortfolioDesc,
    portfolioProjectUrl,
    setPortfolioProjectUrl,
    portfolioThumbUrl,
    setPortfolioThumbUrl,
    portfolioSkills,
    setPortfolioSkills,
    portfolioDate,
    setPortfolioDate,
    name,
    setName,
    displayName,
    setDisplayName,
    phone,
    setPhone,
    bio,
    setBio,
    hourlyRate,
    setHourlyRate,
    currentAvatar,
    avatarUrl,
    setAvatarUrl,
    avatarLoadError,
    setAvatarLoadError,
    cachedAvatarLoadError,
    setCachedAvatarLoadError,
    editAvatarLoadError,
    setEditAvatarLoadError,
    cachedEditAvatarLoadError,
    setCachedEditAvatarLoadError,
    cachedLocalAvatar,
    heroAvatarToRender,
    editAvatarToRender,
    isAvatarModalOpen,
    setIsAvatarModalOpen,
    avatarModalTab,
    setAvatarModalTab,
    customUrlInput,
    setCustomUrlInput,
    selectedPreset,
    setSelectedPreset,
    isUploading,
    dragActive,
    isCropping,
    setIsCropping,
    cropImageSrc,
    setCropImageSrc,
    isViewerOpen,
    setIsViewerOpen,
    coverPreset,
    setCoverPreset,
    isCoverModalOpen,
    setIsCoverModalOpen,
    fileInputRef,
    activeCoverClass,
    handleShareProfile,
    profileStrength,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    processSelectedFile,
    handleDrag,
    handleDrop,
    handleCropComplete,
    handleApplyPreset,
    handleApplyCustomUrl,
    handleRemoveAvatar,
    updateProfileMutation,
    changePasswordMutation,
    savePortfolioMutation,
    deletePortfolioMutation,
    resetPortfolioForm,
    handleOpenAddPortfolio,
    handleOpenEditPortfolio,
    handleSavePortfolioSubmit,
    handleProfileSubmit,
    handlePasswordSubmit,
  };
}

export type ProfileContext = ReturnType<typeof useProfile>;
