import deptAppliancesImg from '../assets/images/dept_appliances_1795606259251.jpg';
import deptBathBodyImg from '../assets/images/dept_bath_body_1795606259474.jpg';
import deptFragranceImg from '../assets/images/dept_fragrance_1795606259967.jpg';
import deptHairImg from '../assets/images/dept_hair_1795606258599.jpg';
import deptMakeupImg from '../assets/images/dept_makeup_1795606258841.jpg';
import deptMomBabyImg from '../assets/images/dept_mom_baby_1795606258972.jpg';
import deptSkinImg from '../assets/images/dept_skin_1795606259090.jpg';
import { CategoryId } from '../types/store';

export interface DepartmentVisual {
  src: string;
  alt: string;
}

export const DEPARTMENT_IMAGES: Record<Exclude<CategoryId, 'all'>, DepartmentVisual> = {
  makeup: {
    src: deptMakeupImg,
    alt: 'Makeup department featuring lipstick, blush compact, and concealer',
  },
  skin: {
    src: deptSkinImg,
    alt: 'Skin care department featuring vitamin C serum, moisturizer jar, and facial cleanser',
  },
  hair: {
    src: deptHairImg,
    alt: 'Hair care department featuring bond-repair shampoo, hair elixir oil, and mask',
  },
  fragrance: {
    src: deptFragranceImg,
    alt: 'Fragrance department featuring luxury crystal eau de parfum bottle',
  },
  'bath-body': {
    src: deptBathBodyImg,
    alt: 'Bath and body department featuring botanical body oil, lotion, and body butter',
  },
  'mom-baby': {
    src: deptMomBabyImg,
    alt: 'Mom and baby department featuring gentle baby wash, soothing balm, and organic cotton cloth',
  },
  appliances: {
    src: deptAppliancesImg,
    alt: 'Appliances department featuring hair dryer, ceramic straightener, and styling brush',
  },
};
